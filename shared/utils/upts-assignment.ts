/** Automatic assignment follows the responsibility configured in the work library. */
export function uptsRoleAssignee(details:{curatorId?:number|null;engineerId?:number|null}|null|undefined,role:unknown):number|null{
 return (role==='CURATOR'?details?.curatorId:details?.engineerId)||null;
}
