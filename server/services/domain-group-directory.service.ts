import { createError, type H3Event } from 'h3'
import { createAdClient, findDomainUser, normalizeDirectoryObjectId, normalizeDirectoryUser, DIRECTORY_USER_ATTRIBUTES, type DirectoryUser } from './ad-directory.service'

export interface DirectorySecurityGroup {
  directoryObjectId: string
  name: string
  distinguishedName: string
}
const guidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const securityGroup = '(objectCategory=group)(groupType:1.2.840.113556.1.4.803:=2147483648)'
import { configuredLabGroups, isLabGroupName, labGroupSearchTerms, labAdditionalDepartment, isLabAdditionalDepartment } from '../utils/lab-department-directory'
const attributes = ['objectGUID', 'cn', 'sAMAccountName', 'distinguishedName', 'dn', 'groupType']

export function escapeLdapFilter(value: string): string {
  return value.replace(/[\\*()\x00]/g, char => `\\${char.charCodeAt(0).toString(16).padStart(2, '0')}`)
}
export function guidLdapFilter(value: string): string {
  if (!guidPattern.test(value)) throw createError({ statusCode: 400, statusMessage: 'INVALID_DIRECTORY_GUID' })
  const bytes = value.replace(/-/g, '').match(/../g)!
  return [3,2,1,0,5,4,7,6,8,9,10,11,12,13,14,15].map(i => `\\${bytes[i]}`).join('')
}
function groupFromRaw(raw: Record<string, unknown>, allowNonSecurity = false): DirectorySecurityGroup | null {
  const id = normalizeDirectoryObjectId(raw.objectGUID)
  const dn = raw.distinguishedName || raw.dn
  const name = raw.cn || raw.sAMAccountName
  if (!id || !guidPattern.test(id) || typeof dn !== 'string' || typeof name !== 'string') return null
  // Do not trust a distribution group even if the server ignored our filter.
  if (!allowNonSecurity && (Number(raw.groupType) & 0x80000000) === 0) return null
  return { directoryObjectId: id, name, distinguishedName: dn }
}
async function queryDirectory(event: H3Event, filter: string, fields: string[], userScope = false, baseOverride?: string) {
  const config = useRuntimeConfig(event).ad as { baseDN: string; groupsBaseDN?: string }
  const baseDN = baseOverride || (userScope ? config.baseDN : config.groupsBaseDN)
  if (!baseDN) throw createError({ statusCode: 503, statusMessage: 'AD_GROUPS_BASE_DN_REQUIRED',
    data: { code: 'AD_GROUPS_BASE_DN_REQUIRED', message: 'Задайте NUXT_AD_GROUPS_BASE_DN для поиска групп AD.' } })
  const client = createAdClient(event)
  return new Promise<{ groups?: Record<string, unknown>[]; users?: Record<string, unknown>[] }>((resolve, reject) => {
    client.find({ baseDN, filter, attributes: fields, includeMembership: [],
      // No referrals across domains; use a configured domain scope.
      entryParser: (entry: any, raw: any, callback: (entry: any) => void) => {
        const rawGuid = Array.isArray(raw?.objectGUID) ? raw.objectGUID[0] : raw?.objectGUID
        if (rawGuid) entry.objectGUID = rawGuid
        callback(entry)
      },
      referrals: { enabled: false } } as any, (error: unknown, result: any) => {
      if (error) reject(createError({ statusCode: 503, statusMessage: 'AD_GROUP_LOOKUP_FAILED',
        data: { code: 'AD_GROUP_LOOKUP_FAILED', message: 'Не удалось проверить группы в Active Directory.' } }))
      else resolve(result || {})
    })
  })
}
export async function searchDirectoryGroups(event: H3Event, search: string): Promise<DirectorySecurityGroup[]> {
  const q = escapeLdapFilter(search.trim())
  const result = await queryDirectory(event, `(&${securityGroup}(|(cn=*${q}*)(sAMAccountName=*${q}*)))`, attributes)
  return (result.groups || []).map(raw => groupFromRaw(raw)).filter((g): g is DirectorySecurityGroup => !!g)
    .sort((a, b) => a.name.localeCompare(b.name)).slice(0, 51)
}
export async function findDirectoryGroup(event: H3Event, id: string): Promise<DirectorySecurityGroup | null> {
  const result = await queryDirectory(event, `(&${securityGroup}(objectGUID=${guidLdapFilter(id)}))`, attributes)
  return (result.groups || []).map(raw => groupFromRaw(raw)).find(g => g?.directoryObjectId === id.toLowerCase()) || null
}
/** Resolve the DB-bound AD object, never a browser-supplied login or group list. */
export async function resolveDomainGroupIds(event: H3Event, directoryObjectId: string, login: string): Promise<string[]> {
  // Use the same identity normalization as login. Do not silently rebind existing users.
  const user = await findDomainUser(login, event)
  if (!user || user.directoryObjectId !== directoryObjectId.toLowerCase() || user.accountDisabled || !user.distinguishedName) return []
  const groups = await queryDirectory(event,
    `(&${securityGroup}(member:1.2.840.113556.1.4.1941:=${escapeLdapFilter(user.distinguishedName)}))`, attributes)
  // Includes nested member links. AD primaryGroupID is deliberately not interpreted as a role.
  return [...new Set((groups.groups || []).map(raw => groupFromRaw(raw)).filter((g): g is DirectorySecurityGroup => !!g)
    .map(g => g.directoryObjectId))].sort()
}

/** Identity IDs only; callers must intersect with ACTIVE, AD-bound Space accounts. */
export async function directoryGroupUserIds(event: H3Event, id: string): Promise<string[]> {
  const group = await findDirectoryGroup(event, id)
  if (!group) throw createError({ statusCode: 409, message: 'Доменная группа не найдена. Обновите её в центре администрирования.' })
  const result = await queryDirectory(event,
    `(&(objectCategory=person)(objectClass=user)(!(userAccountControl:1.2.840.113556.1.4.803:=2))(memberOf:1.2.840.113556.1.4.1941:=${escapeLdapFilter(group.distinguishedName)}))`,
    ['objectGUID', 'sAMAccountName', 'userAccountControl'], true)
  return [...new Set((result.users || []).filter(u => (Number(u.userAccountControl || 0) & 2) === 0)
    .map(u => normalizeDirectoryObjectId(u.objectGUID)?.toLowerCase()).filter((id): id is string => !!id))]
}

/** Complete ULK roster, not the admin search's 51-result preview. Only this card uses it. */
export async function listLabDirectoryMembers(event: H3Event): Promise<DirectoryUser[]> {
  const config = useRuntimeConfig(event).ad as { groupsBaseDN?: string };
  // Search the configured AD domain, not just a single regional OU or the portal's user cache.
  const domainDN = config.groupsBaseDN?.split(',').map(part => part.trim()).filter(part => /^DC=/i.test(part)).join(',');
  if (!domainDN) throw new Error('ULK_AD_DOMAIN_SCOPE_MISSING');
  const explicit = configuredLabGroups(process.env.SPACE_ULK_AD_GROUPS);
  const terms = explicit.length ? (process.env.SPACE_ULK_AD_GROUPS ?? '').split(';').map(name => name.trim()).filter(Boolean) : labGroupSearchTerms;
  const conditions = terms.flatMap(term => {
    const q = escapeLdapFilter(term);
    return [`(cn=${explicit.length ? q : `*${q}*`})`, `(sAMAccountName=${explicit.length ? q : `*${q}*`})`];
  }).join('');
  // Card-only exception: also include the named department group, even if non-security.
  const additional = escapeLdapFilter(labAdditionalDepartment);
  const result = await queryDirectory(event, `(&(objectCategory=group)(|(&${securityGroup}(|${conditions}))(cn=${additional})(sAMAccountName=${additional})))`, [...attributes, 'objectCategory', 'objectClass'], false, domainDN);
  const groups = new Map<string, DirectorySecurityGroup>();
  const matchedNames = new Set<string>();
  for (const raw of result.groups || []) {
    const names = [raw.cn, raw.sAMAccountName].filter((name): name is string => typeof name === 'string');
    if (!names.some(name => isLabGroupName(name, explicit))) continue;
    const group = groupFromRaw(raw, names.some(isLabAdditionalDepartment));
    if (!group) throw new Error('ULK_AD_GROUP_IDENTITY_INVALID');
    groups.set(group.directoryObjectId, group);
    for (const name of names) for (const normalized of configuredLabGroups(name)) matchedNames.add(normalized);
  }
  if (!groups.size || explicit.some(name => !matchedNames.has(name))) throw new Error('ULK_AD_GROUPS_NOT_FOUND');
  const selected = [...groups.values()];
  const members: DirectoryUser[] = [];
  // Bound the LDAP filter size; a failure in any batch invalidates the whole result.
  for (let offset = 0; offset < selected.length; offset += 20) {
    const membership = selected.slice(offset, offset + 20).map(group => `(memberOf:1.2.840.113556.1.4.1941:=${escapeLdapFilter(group.distinguishedName)})`).join('');
    const batch = await queryDirectory(event, `(&(objectCategory=person)(objectClass=user)(!(userAccountControl:1.2.840.113556.1.4.803:=2))(|${membership}))`, [...DIRECTORY_USER_ATTRIBUTES, 'objectCategory', 'objectClass'], true, domainDN);
    for (const raw of batch.users || []) {
      const user = normalizeDirectoryUser(raw);
      if (!user?.directoryObjectId) throw new Error('ULK_AD_MEMBER_IDENTITY_INVALID');
      if (!user.accountDisabled) members.push(user);
    }
  }
  // The phonebook displays AD department rather than group membership. Include the
  // exact department as another card-only source; never use it to grant access.
  const departmentResult = await queryDirectory(event,
    `(&(objectCategory=person)(objectClass=user)(!(userAccountControl:1.2.840.113556.1.4.803:=2))(department=${additional}))`,
    [...DIRECTORY_USER_ATTRIBUTES, 'objectCategory', 'objectClass'], true, domainDN);
  let departmentCount = 0;
  for (const raw of departmentResult.users || []) {
    const user = normalizeDirectoryUser(raw);
    if (!user || !isLabAdditionalDepartment(user.department)) continue;
    if (!user.directoryObjectId) throw new Error('ULK_AD_MEMBER_IDENTITY_INVALID');
    if (!user.accountDisabled) { members.push(user); departmentCount++; }
  }
  console.info(`[ULK AD] Department match: ${labAdditionalDepartment}; active accounts: ${departmentCount}`);
  console.info(`[ULK AD] Groups: ${selected.map(group => group.name).join('; ')}`);
  return members;
}
