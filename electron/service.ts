import { z } from "zod";
import clean from "sanitize-html";
import { DittoDatabase } from "./database";
import { plainText } from "./link-utils";

const str = z.string();
const id = str.min(1);
const empty = z.strictObject({});
const byId = z.strictObject({ id });
const nullable = str.nullable();
const timestamp = z.iso.datetime({ offset: true });
const context = z.object({
  type: z.enum(["teams-call","phone-call","email","teams-chat","meeting","other"]),
  people: z.array(str), organization: nullable.optional(), email: nullable.optional(),
  occurredAt: nullable.optional(), description: nullable.optional()
});
const fields = {
  title: str.trim().min(1), sectionId: nullable, dueAt: nullable, context: context.nullable(),
  contactPeople: z.array(str), bodyHtml: str, bodyText: str
};
const note = z.object({
  ...fields, parentId: nullable, id, status: z.enum(["open","completed"]), flagged: z.boolean(),
  completedAt: nullable, deletedAt: nullable, createdAt: str, updatedAt: str,
  links: z.array(z.object({url:str,text:nullable})), commentCount: z.number()
});
const section = z.object({ id, name:str, sortOrder:z.number() });
const comment = z.object({ id, noteId:id, bodyHtml:str, bodyText:str, createdAt:str, updatedAt:str });
const count = z.object({count:z.number()});
const commentInput = z.strictObject({id, bodyHtml:str.optional(), bodyText:str.optional()});
const query = z.strictObject({ search:str.default(""), scope:z.enum(["all","contact-people","context-people"]).default("all"), status:z.enum(["open","completed","all"]).default("all"), exact:z.boolean().default(false) });
const history = z.object({id, type:str, createdAt:str, changes:z.record(str,z.unknown()), snapshot:z.record(str,z.unknown())});

function body(input:{bodyHtml?:string;bodyText?:string}) {
  if(input.bodyHtml !== undefined && input.bodyText !== undefined) throw Error("Ange endast bodyHtml eller bodyText");
  if(input.bodyText !== undefined) return input.bodyText.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\r?\n/g,"<br>");
  return clean(input.bodyHtml ?? "", {
    allowedTags:[...clean.defaults.allowedTags,"img","s","u"], allowedAttributes:{a:["href"],img:["src","alt","title"]},
    allowedSchemes:["http","https","tel","mailto"], allowedSchemesByTag:{img:["http","https","data","blob"]},
    exclusiveFilter: frame => frame.tag === "img" && /^data:/i.test(frame.attribs.src ?? "") && !/^data:image\/(png|jpeg|gif|webp|avif);base64,/i.test(frame.attribs.src)
  });
}
function present<T extends { bodyHtml:string }>(row:T) {
  const bodyHtml = body({bodyHtml:row.bodyHtml});
  return {...row, bodyHtml, bodyText:plainText(bodyHtml)};
}
type Access = "read" | "safe-write" | "destructive" | "ui-only";
function op<I extends z.ZodObject, O extends z.ZodType>(access:Access, description:string, input:I, result:O, run:(args:z.output<I>)=>unknown) {
  return {access, description, input, output:z.object({result}), call:(args:unknown)=>result.parse(run(input.parse(args)))};
}

export class DittoService {
  readonly tools;
  constructor(readonly db:DittoDatabase) {
    const get = (key:string) => {
      const current=db.get(key);
      if(!current) throw Error("Anteckningen hittades inte");
      return current;
    };
    const list = (q:z.output<typeof query>) => db.list(q.search,q.scope,q.status,q.exact)
      .filter(n => q.status === "all" || n.status === q.status).map(present);
    this.tools = {
      ditto_list_notes:op("read","Lista aktiva anteckningar och underanteckningar",query,z.array(note),list),
      ditto_search_notes:op("read","Sök i anteckningar eller personer",query.extend({search:id}),z.array(note),list),
      ditto_get_note:op("read","Hämta en anteckning",byId,note,a=>present(get(a.id))),
      ditto_list_sections:op("read","Lista sektioner i visningsordning",empty,z.array(section),()=>db.listSections()),
      ditto_list_comments:op("read","Lista kommentarer på anteckningen, senaste först",byId,z.array(comment),a=>db.listComments(a.id).map(present)),
      ditto_get_note_history:op("read","Läs anteckningens historik",byId,z.array(history),a=>db.events(a.id).map(e=>({...e,snapshot:present(e.snapshot)}))),
      ditto_list_trash:op("read","Lista papperskorgen",empty,z.array(note),()=>db.listTrash().map(present)),
      ditto_create_note:op("safe-write","Skapa anteckning, valfritt under parentId",z.strictObject({...fields,parentId:nullable}).partial().required({title:true}),note,a=>{
        validateDates(a);
        if(a.parentId) get(a.parentId);
        return present(db.save({...a,context:normalizeContext(a.context),bodyHtml:body(a)}));
      }),
      ditto_update_note:op("safe-write","Uppdatera angivna fält med senast läst updatedAt",z.strictObject(fields).partial().extend({id,updatedAt:id}),note,a=>{
        validateDates(a);
        const current=get(a.id);
        if(current.updatedAt!==a.updatedAt) throw Error("Konflikt: anteckningen har ändrats. Läs in den sparade versionen.");
        const html=a.bodyHtml===undefined && a.bodyText===undefined ? current.bodyHtml : body(a);
        return present(db.save({...current,...a,context:a.context===undefined ? current.context : normalizeContext(a.context),bodyHtml:html}));
      }),
      ditto_set_note_status:op("safe-write","Sätt status, inkludera valfritt underanteckningar vid slutförande",byId.extend({status:note.shape.status,includeDescendants:z.boolean().default(false)}),note,a=>{
        const current=get(a.id);
        if(a.status==="completed") return present(db.complete(a.id,a.includeDescendants).note);
        return present(current.status==="open" ? current : db.toggle(a.id));
      }),
      ditto_set_note_flag:op("safe-write","Sätt flaggning",byId.extend({flagged:z.boolean()}),note,a=>{
        const current=get(a.id);
        return present(current.flagged===a.flagged ? current : db.toggleFlag(a.id));
      }),
      ditto_promote_note:op("safe-write","Gör till huvudanteckning",byId,note,a=>present(db.promote(a.id))),
      ditto_move_note_to_trash:op("safe-write","Flytta anteckningen och dess barn till papperskorgen",byId,count,a=>db.trash(a.id)),
      ditto_restore_note:op("safe-write","Återställ anteckning och barn från papperskorgen",byId,count,a=>{
        const trashed=db.listTrash(); const target=trashed.find(n=>n.id===a.id);
        if(target?.parentId && trashed.some(n=>n.id===target.parentId)) throw Error("Återställ huvudanteckningen först");
        return db.restore(a.id);
      }),
      ditto_add_comment:op("safe-write","Lägg till kommentar på anteckning med angivet id",commentInput,comment,a=>present(db.addComment(a.id,body(a)))),
      ditto_update_comment:op("safe-write","Redigera kommentar med angivet kommentar-id",commentInput.extend({updatedAt:id.optional()}),comment,a=>present(db.updateComment(a.id,body(a),a.updatedAt))),
      ditto_create_section:op("safe-write","Skapa sektion",z.strictObject({name:id}),section,a=>db.createSection(a.name)),
      ditto_rename_section:op("safe-write","Byt sektionsnamn",byId.extend({name:id}),section,a=>db.renameSection(a.id,a.name)),
      ditto_reorder_sections:op("safe-write","Ange samtliga sektions-id i önskad ordning",z.strictObject({ids:z.array(id)}),z.array(section),a=>db.reorderSections(a.ids))
    };
  }
  invoke(name:keyof DittoService["tools"],args:unknown,readOnly=false) {
    const tool=this.tools[name];
    if(tool.access==="read") return tool.call(args);
    if(readOnly || tool.access!=="safe-write") throw Error("Skrivskyddat");
    return this.db.write(()=>tool.call(args));
  }
}
function validateDates(input: {dueAt?: string | null; context?: z.output<typeof context> | null}) {
  if(input.dueAt) timestamp.parse(input.dueAt);
  if(input.context?.occurredAt && !Number.isFinite(Date.parse(input.context.occurredAt))) throw Error("Ogiltig tidpunkt för sammanhang");
}
function normalizeContext(value:z.output<typeof context>|null|undefined) {
  return value && {...value,organization:value.organization??undefined,email:value.email??undefined,description:value.description??undefined,occurredAt:value.occurredAt??undefined};
}
