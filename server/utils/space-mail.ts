import { SPACE_MAIL_LAYOUT } from './space-mail-layout';

export interface SpaceMailPresentation {
  category: string;
  siteUrl?: string;
  title?: string;
  automatic?: boolean;
  tone?: 'normal' | 'warning';
  action?: { url: string; label: string };
  links?: ReadonlyArray<{ url: string; label: string }>;
  details?: ReadonlyArray<{ label: string; value: string }>;
  footerNote?: string;
  generatedAt?: Date;
}

const FONT = 'font-family:Arial,Helvetica,sans-serif;';
const esc = (value: string) => value.replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]!));

function portalBase(value?: string): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    // Never add links to insecure or ambiguous origins. The original plain text
    // is retained, even when the deployment URL cannot be used for HTML links.
    return url.protocol === 'https:' && !url.username && !url.password
      ? new URL('/', url.origin) : null;
  } catch { return null; }
}
function safeAction(base: URL | null, value?: string): URL | null {
  if (!base || !value) return null;
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' && url.origin === base.origin &&
      !url.username && !url.password ? url : null;
  } catch { return null; }
}
function link(url: string, label: string) {
  return `<a href="${esc(url)}" style="color:#315F87;text-decoration:underline;">${esc(label)}</a>`;
}
function renderBody(text: string, action: URL | null, label: string, links: ReadonlyArray<{url:URL;label:string}> = []) {
  const paragraphs = text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/);
  return paragraphs.map((part, index) => {
    const lines = part.split('\n').map(line => {
      const item = links.find(item => line === item.url.href);
      if (item) return link(item.url.href, item.label);
      // Only a server-provided, validated action URL is linked. Other text,
      // including any user-supplied HTML or links, remains escaped text.
      if (action && line.includes(action.href)) {
        return line.split(action.href).map(esc).join(link(action.href, label));
      }
      return esc(line);
    }).join('<br>');
    const greeting = index === 0 && /^Здравствуйте[!,]/.test(part) && !part.includes('\n');
    return `<p style="margin:0 0 12px;${FONT}font-size:15px;line-height:23px;${greeting ? 'font-weight:bold;' : ''}">${lines || '&nbsp;'}</p>`;
  }).join('\n');
}
function renderDetails(details: SpaceMailPresentation['details']) {
  if (!details?.length) return '';
  const rows = details.map(item => `<tr><td width="34%" valign="top" style="padding:10px 8px 10px 12px;border-bottom:1px solid #D4DFE9;${FONT}color:#52657A;font-size:13px;line-height:20px;">${esc(item.label)}</td><td valign="top" style="padding:10px 12px 10px 4px;border-bottom:1px solid #D4DFE9;${FONT}color:#243447;font-size:14px;line-height:20px;font-weight:bold;word-wrap:break-word;overflow-wrap:anywhere;">${esc(item.value)}</td></tr>`).join('\n');
  return `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#F4F7FA" style="width:100%;background-color:#F4F7FA;border:1px solid #D4DFE9;"><tr><td colspan="2" bgcolor="#E5EDF5" style="padding:10px 12px;background-color:#E5EDF5;${FONT}font-size:13px;font-weight:bold;line-height:19px;color:#243447;">Сведения</td></tr>${rows}</table>`;
}

/** Render the same original message as an HTML alternative, without executing HTML from the database. */
export function renderSpaceMail(subject: string, text: string, view: SpaceMailPresentation): string {
  const base = portalBase(view.siteUrl);
  const action = safeAction(base, view.action?.url);
  const actionLabel = view.action?.label || 'Открыть в Space';
  const prefs = view.automatic && base ? new URL('/profile', base).href : null;
  const title = view.title || subject;
  const date = view.generatedAt || new Date();
  const day = new Intl.DateTimeFormat('ru-RU', {timeZone:'Europe/Moscow', day:'2-digit', month:'2-digit', year:'numeric'}).format(date);
  const year = new Intl.DateTimeFormat('ru-RU', {timeZone:'Europe/Moscow', year:'numeric'}).format(date);
  const accent = view.tone === 'warning' ? '#805B19' : '#315F87';
  const button = action ? `<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin-top:16px;"><tr><td align="center" bgcolor="${accent}" style="padding:12px 18px;background-color:${accent};border:1px solid ${accent};"><a href="${esc(action.href)}" style="display:inline-block;${FONT}font-size:15px;font-weight:bold;line-height:22px;color:#FFFFFF;text-decoration:underline;">${esc(actionLabel)}</a></td></tr></table>` : '';
  const fallback = base ? `<p style="margin:13px 0 0;font-size:12px;line-height:19px;color:#52657A;">Вход в Space: ${link(base.href, base.hostname)}.</p>` : '';
  const footer = view.footerNote || (view.automatic
    ? 'Это автоматическое рабочее уведомление Space. Настройки получения писем можно изменить в личном кабинете.'
    : 'Письмо сформировано корпоративным порталом Space.');
  const fragments: Record<string,string> = {
    TITLE: esc(title), CATEGORY: esc(view.category), EVENT_META: `Сформировано: ${esc(day)} (МСК)`,
    BODY: renderBody(text, action, actionLabel, (view.links || []).flatMap(item => {const url=safeAction(base,item.url);return url?[{url,label:item.label}]:[];})), DETAILS: renderDetails(view.details), ACTION: button + fallback,
    FOOTER_NOTE: esc(footer), PREFERENCES: prefs ? `<p style="margin:0 0 6px;">${link(prefs, 'Настроить почтовые уведомления')}</p>` : '', YEAR: esc(year),
  };
  // Substitute once: literal {{...}} in a message never becomes a new template marker.
  return SPACE_MAIL_LAYOUT.replace(/\{\{([A-Z_]+)\}\}/g, (marker, key: string) => Object.prototype.hasOwnProperty.call(fragments,key) ? fragments[key]! : marker);
}

/** Preserve Nodemailer envelope, subject, Message-ID, attachments and all caller options. */
export function withSpaceMail<T extends {subject: string; text: string}>(mail: T, view: SpaceMailPresentation): T & {html: string} {
  const base = portalBase(view.siteUrl);
  const action = safeAction(base, view.action?.url);
  let text = mail.text;
  if (action && !text.includes(action.href)) text += `\n\n${view.action?.label || 'Открыть в Space'}: ${action.href}`;
  if (view.automatic && base) text += `\n\nНастроить почтовые уведомления: ${new URL('/profile', base).href}`;
  return {...mail, text, html: renderSpaceMail(mail.subject, mail.text, view)};
}
