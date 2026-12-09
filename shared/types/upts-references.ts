export type UptsReferenceEntry={id:number;kind:'ROAD'|'LOCATION';name:string;parentId:number|null;active:boolean;version:number};
export type UptsReferencePage={items:UptsReferenceEntry[];more:boolean};
