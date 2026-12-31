/* Brain Not Found : panel d'administration (statistiques, gestion des membres, journal des mutes, bloc-notes, invitations, sondages).
   Les données et les actions ne sont permises qu'à un administrateur : c'est le serveur qui l'impose.
   Note : une requête renvoie au plus 1000 lignes ; c'est largement suffisant pour une petite communauté. */
let adminData = null;
const MUTE_COLUMNS="id,member_id,reason,muted_on,created_by,created_at";
const openJournals=new Set(); /* membres dont le journal de mutes est déplié */

function showTab(name){
  ["stats","members","notes","invites","polls","requests","messages"].forEach(t=>{
    $("panel-"+t).classList.toggle("hidden",t!==name);
    $("tab-"+t).classList.toggle("active",t===name);
  });
}

function frDate(value){return new Date(value).toLocaleDateString("fr-FR",{day:"2-digit",month:"short",year:"numeric"})}

async function loadAdminData(){
  $("stats-error").textContent="";
  const [profiles,comments,votes,polls,articles,mutes]=await Promise.all([
    sb.from("profiles").select("id,nickname,role,created_at,verified").order("created_at",{ascending:false}),
    sb.from("comments").select("id,article_id,author_id,parent_id,created_at"),
    sb.rpc("admin_vote_stats"),
    sb.from("polls").select("id,active,draft,ends_at"),
    sb.from("articles").select("id,number,title").order("number"),
    sb.from("member_mutes").select(MUTE_COLUMNS).order("muted_on",{ascending:false}).order("created_at",{ascending:false})
  ]);
  const failed=[profiles,comments,votes,polls,articles,mutes].find(r=>r.error);
  if(failed){$("stats-error").textContent="Impossible de charger les données : "+failed.error.message;return}
  adminData={
    profiles:profiles.data||[],
    comments:comments.data||[],
    votes:votes.data||[],
    polls:polls.data||[],
    articles:articles.data||[],
    mutes:mutes.data||[]
  };
  renderStats();
  renderMembers();
  await loadRequests();
  await loadMessages();
  await loadNotes();
  await loadInvitations();
  await loadAdminPolls();
}

function renderStats(){
  const d=adminData;
  const weekAgo=Date.now()-7*24*3600*1000;
  const admins=d.profiles.filter(p=>p.role==="admin").length;
  const verified=d.profiles.filter(p=>p.verified).length;
  const recent=d.comments.filter(c=>new Date(c.created_at).getTime()>=weekAgo).length;
  const live=d.polls.filter(p=>!p.draft);
  const open=live.filter(p=>p.active&&!(p.ends_at&&new Date(p.ends_at).getTime()<=Date.now())).length;
  const cards=[
    [d.profiles.length,"Profils inscrits"],
    [verified,"Profils vérifiés"],
    [admins,"Administrateurs"],
    [d.comments.length,"Commentaires"],
    [recent,"Commentaires (7 derniers jours)"],
    [open,"Sondages ouverts"],
    [live.length-open,"Sondages clos"],
    [d.votes.reduce((n,v)=>n+v.votes,0),"Votes enregistrés"]
  ];
  $("stat-cards").innerHTML=cards.map(([value,label])=>`<div class="stat-card"><div class="stat-value">${value}</div><div class="stat-label">${esc(label)}</div></div>`).join("");
  $("stat-articles").innerHTML=d.articles.map(a=>{
    const count=d.comments.filter(c=>c.article_id===a.id).length;
    return `<div class="member-row"><span class="member-name">${esc(a.number)}. ${esc(a.title)}</span><span class="member-date">${count} commentaire(s)</span></div>`;
  }).join("")||'<p class="muted">Aucun article.</p>';
}

/* ---- Journal des mutes : simple trace écrite (date + motif), sans effet technique sur le membre ---- */
function mutedDate(value){
  const [y,m,d]=String(value).split("-").map(Number);
  return new Date(y,m-1,d).toLocaleDateString("fr-FR",{day:"2-digit",month:"short",year:"numeric"});
}

function todayInputValue(){
  const t=new Date();
  return `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,"0")}-${String(t.getDate()).padStart(2,"0")}`;
}

function journalHtml(p,list){
  const rows=list.map(m=>{
    const by=m.created_by?esc(ownerName(m.created_by)):"un ancien administrateur";
    return `<div class="mute-entry"><div class="mute-entry-text"><span class="mute-entry-date">${mutedDate(m.muted_on)}</span> ${esc(m.reason)}<span class="mute-entry-by"> · noté par ${by}</span></div>`
      +`<button class="text-button danger" type="button" data-action="mute-delete" data-id="${esc(m.id)}">Supprimer</button></div>`;
  }).join("")||'<p class="muted mute-empty">Aucun mute noté pour ce membre.</p>';
  return `<div class="mute-journal"><p class="muted mute-hint">Journal interne : il garde une trace, il n'empêche pas le membre d'écrire.</p>${rows}`
    +`<div class="mute-form"><input class="mute-date" type="date" value="${todayInputValue()}" aria-label="Date du mute">`
    +`<input class="mute-reason" type="text" maxlength="300" placeholder="Motif (300 caractères maximum)" aria-label="Motif du mute">`
    +`<button class="button button-primary small-button" type="button" data-action="mute-add" data-id="${p.id}">Ajouter</button></div></div>`;
}

function memberCard(p,commentsBy,votesBy,mutesBy){
  const isSelf=!!currentUser&&p.id===currentUser.id;
  const isAdminProfile=p.role==="admin";
  const tags=(isAdminProfile?' <span class="role-tag">Admin</span>':"")+(p.verified?' <span class="verified-tag">Vérifié</span>':"")+(isSelf?' <span class="role-tag">Vous</span>':"");
  const actions=[
    `<button class="text-button" type="button" data-action="rename" data-id="${p.id}">Renommer</button>`,
    `<button class="text-button" type="button" data-action="verify" data-id="${p.id}">${p.verified?"Retirer « vérifié »":"Marquer vérifié"}</button>`,
    `<button class="text-button" type="button" data-action="mutes" data-id="${p.id}">${openJournals.has(p.id)?"Masquer le journal":"Journal des mutes"}</button>`,
    isSelf?"":`<button class="text-button" type="button" data-action="reset-link" data-id="${p.id}">Lien de réinitialisation</button>`,
    isSelf?"":`<button class="text-button" type="button" data-action="role" data-id="${p.id}">${isAdminProfile?"Rétrograder":"Promouvoir admin"}</button>`,
    (isSelf||isAdminProfile)?"":`<button class="text-button danger" type="button" data-action="delete" data-id="${p.id}">Supprimer</button>`
  ].join("");
  return `<div class="member-card"><div class="member-row"><span class="member-name">${esc(p.nickname)}${tags}<span class="member-meta"> · ${commentsBy[p.id]||0} commentaire(s) · ${votesBy[p.id]||0} vote(s) · ${(mutesBy[p.id]||[]).length} mute(s)</span></span><span class="member-date">${frDate(p.created_at)}</span></div><div class="member-actions">${actions}</div>${openJournals.has(p.id)?journalHtml(p,mutesBy[p.id]||[]):""}</div>`;
}

function renderMembers(){
  const d=adminData;
  const query=$("member-search").value.trim().toLowerCase();
  const commentsBy={},votesBy={},mutesBy={};
  d.comments.forEach(c=>{commentsBy[c.author_id]=(commentsBy[c.author_id]||0)+1});
  d.votes.forEach(v=>{votesBy[v.user_id]=v.votes});
  d.mutes.forEach(m=>{(mutesBy[m.member_id]=mutesBy[m.member_id]||[]).push(m)});
  const rows=d.profiles.filter(p=>!query||String(p.nickname).toLowerCase().includes(query));
  $("members-count").textContent=`${rows.length} / ${d.profiles.length} profil(s)`;
  $("members-list").innerHTML=rows.map(p=>memberCard(p,commentsBy,votesBy,mutesBy)).join("")||'<p class="muted">Aucun résultat.</p>';
}

/* ---- Actions sur un membre ---- */
async function renameMember(p){
  const input=prompt(`Nouveau pseudonyme pour « ${p.nickname} » (2 à 32 caractères) :`,p.nickname);
  if(input===null)return;
  const nickname=input.trim();
  if(nickname===p.nickname)return;
  if(nickname.length<2||nickname.length>32||/[<>]/.test(nickname))return toast("Pseudonyme invalide (2 à 32 caractères, sans < ni >).");
  const {error}=await sb.from("profiles").update({nickname}).eq("id",p.id);
  if(error)return toast(error.code==="23505"?"Ce pseudonyme est déjà pris.":error.message);
  toast("Pseudonyme modifié. Les anciens commentaires gardent l'ancien nom.");
  await loadAdminData();
}

async function toggleVerified(p){
  const verified=!p.verified;
  const {error}=await sb.from("profiles").update({verified,verified_at:verified?new Date().toISOString():null}).eq("id",p.id);
  if(error)return toast(error.message);
  toast(verified?"Profil marqué comme vérifié.":"Mention « vérifié » retirée.");
  await loadAdminData();
}

async function toggleRole(p){
  const toAdmin=p.role!=="admin";
  const message=toAdmin
    ? `Donner les droits d'administration à « ${p.nickname} » ?\n\nCette personne pourra modifier le règlement, supprimer des commentaires, gérer les sondages et les membres.`
    : `Retirer les droits d'administration à « ${p.nickname} » ?`;
  if(!confirm(message))return;
  const {error}=await sb.from("profiles").update({role:toAdmin?"admin":"member"}).eq("id",p.id);
  if(error)return toast(error.message);
  toast(toAdmin?"Droits d'administration accordés.":"Droits d'administration retirés.");
  await loadAdminData();
}

async function deleteMember(p){
  const d=adminData;
  /* Supprimer un membre efface ses commentaires, et aussi les réponses d'autres membres rattachées à ces commentaires. */
  const own=d.comments.filter(c=>c.author_id===p.id);
  const doomed=new Set(own.map(c=>c.id));
  let grew=true;
  while(grew){
    grew=false;
    d.comments.forEach(c=>{if(c.parent_id&&doomed.has(c.parent_id)&&!doomed.has(c.id)){doomed.add(c.id);grew=true}});
  }
  const others=doomed.size-own.length;
  const votes=(d.votes.find(v=>v.user_id===p.id)||{votes:0}).votes;
  const mutes=d.mutes.filter(m=>m.member_id===p.id).length;
  const typed=prompt(
    `Supprimer définitivement « ${p.nickname} » ?\n\nCela efface aussi :\n- ${own.length} commentaire(s) écrit(s) par ce membre`
    +(others?`, ainsi que ${others} réponse(s) d'autres membres rattachées à ses commentaires`:"")
    +`\n- ${votes} vote(s)\n- ${mutes} mute(s) du journal\n\nCette action est irréversible. Pour confirmer, retapez son pseudonyme :`
  );
  if(typed===null)return;
  if(typed.trim().toLowerCase()!==String(p.nickname).toLowerCase())return toast("Pseudonyme incorrect : suppression annulée.");
  const {error}=await sb.rpc("admin_delete_member",{p_id:p.id});
  if(error)return toast(error.message);
  toast("Membre supprimé.");
  await loadAdminData();
}

/* ---- Actions du journal des mutes ---- */
function toggleJournal(p){
  if(openJournals.has(p.id))openJournals.delete(p.id);else openJournals.add(p.id);
  renderMembers();
}

async function loadMutes(){
  const {data,error}=await sb.from("member_mutes").select(MUTE_COLUMNS).order("muted_on",{ascending:false}).order("created_at",{ascending:false});
  if(error)return toast("Impossible de charger le journal : "+error.message);
  adminData.mutes=data||[];
  renderMembers();
}

async function addMute(p,box,button){
  const reason=box.querySelector(".mute-reason").value.trim();
  const mutedOn=box.querySelector(".mute-date").value;
  if(reason.length<1||reason.length>300)return toast("Le motif doit faire entre 1 et 300 caractères.");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(mutedOn))return toast("Choisissez une date valide.");
  if(!ensureUser())return;
  button.disabled=true;
  try{
    const {data,error}=await sb.from("member_mutes").insert({member_id:p.id,reason,muted_on:mutedOn,created_by:currentUser.id}).select("id");
    if(error)return toast(error.message);
    if(!data||!data.length)return toast("Ajout refusé.");
    toast("Mute noté dans le journal.");
    await loadMutes();
  }finally{
    button.disabled=false;
  }
}

async function deleteMute(id){
  const m=adminData.mutes.find(x=>x.id===id);
  if(!m)return;
  const p=adminData.profiles.find(x=>x.id===m.member_id);
  if(!confirm(`Supprimer cette ligne du journal de « ${p?p.nickname:"ce membre"} » ?\n\n${mutedDate(m.muted_on)} : ${m.reason}\n\nCette action est irréversible.`))return;
  const {data,error}=await sb.from("member_mutes").delete().eq("id",id).select("id");
  if(error)return toast(error.message);
  if(!data||!data.length)return toast("Suppression refusée ou ligne déjà supprimée.");
  toast("Ligne supprimée du journal.");
  await loadMutes();
}

$("members-list").addEventListener("click",e=>{
  const button=e.target.closest("button[data-action]");
  if(!button||!isAdmin()||!adminData)return;
  const action=button.dataset.action;
  if(action==="mute-delete"){deleteMute(button.dataset.id);return}
  const p=adminData.profiles.find(x=>x.id===button.dataset.id);
  if(!p)return;
  if(action==="rename")renameMember(p);
  else if(action==="verify")toggleVerified(p);
  else if(action==="role")toggleRole(p);
  else if(action==="delete")deleteMember(p);
  else if(action==="mutes")toggleJournal(p);
  else if(action==="mute-add")addMute(p,button.closest(".mute-journal"),button);
  else if(action==="reset-link")createInvitation(null,p.id,p.nickname);
});

/* Touche Entrée dans le champ « motif » = bouton Ajouter */
$("members-list").addEventListener("keydown",e=>{
  if(e.key!=="Enter"||!e.target.matches("input.mute-reason"))return;
  e.preventDefault();
  const add=e.target.closest(".mute-journal").querySelector('button[data-action="mute-add"]');
  if(add)add.click();
});

$("purge-sessions").addEventListener("click",async()=>{
  if(!isAdmin())return;
  if(!confirm("Supprimer les sessions anonymes vides (sans profil) vieilles de plus d'un jour ?\n\nCela ne touche aucun membre."))return;
  const {data,error}=await sb.rpc("admin_purge_empty_sessions");
  if(error)return toast(error.message);
  toast(`${data} session(s) vide(s) supprimée(s).`);
});

/* ---- Bloc-notes administrateur ----
   Les notes sont stockées dans la table admin_notes. C'est Supabase (RLS) qui réserve l'accès
   aux administrateurs et qui garde les notes personnelles privées : l'interface ne fait que suivre. */
let adminNotes=[];
let editingNoteId=null;

/* Texte sûr : tout est échappé, et seuls les liens http et https deviennent cliquables. */
function linkify(text){
  const re=/https?:\/\/[^\s<>"']+/gi;
  let out="",last=0,m;
  while((m=re.exec(text))!==null){
    let url=m[0],tail="";
    const trailing=url.match(/[.,;:!?]+$/);
    if(trailing){tail=trailing[0];url=url.slice(0,-tail.length)}
    if(url.endsWith(")")&&!url.includes("(")){url=url.slice(0,-1);tail=")"+tail}
    out+=esc(text.slice(last,m.index))+`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`+esc(tail);
    last=m.index+m[0].length;
  }
  return out+esc(text.slice(last));
}

async function loadNotes(){
  $("notes-error").textContent="";
  const {data,error}=await sb.from("admin_notes").select("id,scope,owner_id,title,body,created_at,updated_at").order("updated_at",{ascending:false});
  if(error){
    adminNotes=[];
    $("notes-error").textContent="Impossible de charger les notes : "+error.message;
  }else{
    adminNotes=data||[];
  }
  renderNotes();
}

function ownerName(id){
  if(currentUser&&id===currentUser.id)return "vous";
  const p=adminData?adminData.profiles.find(x=>x.id===id):null;
  return p?p.nickname:"un administrateur";
}

function noteCard(n){
  const shared=n.scope==="shared";
  const edited=new Date(n.updated_at).getTime()-new Date(n.created_at).getTime()>1000;
  const tag=shared?'<span class="notes-scope">Partagée</span>':'<span class="notes-scope personal">Personnelle</span>';
  const meta=(shared?"Par "+esc(ownerName(n.owner_id))+" · ":"")+(edited?"modifiée le ":"créée le ")+frDate(edited?n.updated_at:n.created_at);
  return `<div class="notes-item"><div class="notes-item-head"><h3 class="notes-item-title">${esc(n.title)}</h3>${tag}</div>`
    +`<div class="notes-item-meta">${meta}</div>`
    +(n.body?`<div class="notes-item-body">${linkify(n.body)}</div>`:"")
    +`<div class="notes-item-actions">`
    +`<button class="text-button" type="button" data-action="copy" data-id="${esc(n.id)}">Copier</button>`
    +`<button class="text-button" type="button" data-action="edit" data-id="${esc(n.id)}">Modifier</button>`
    +`<button class="text-button danger" type="button" data-action="delete" data-id="${esc(n.id)}">Supprimer</button>`
    +`</div></div>`;
}

function renderNotes(){
  const filter=$("note-filter").value;
  const rows=adminNotes.filter(n=>filter==="all"||n.scope===filter);
  $("notes-count").textContent=`${rows.length} note(s)`;
  $("notes-list").innerHTML=rows.map(noteCard).join("")||'<p class="muted">Aucune note pour le moment.</p>';
}

function resetNoteForm(){
  editingNoteId=null;
  $("note-form").reset();
  $("note-scope").disabled=false;
  $("note-form-title").textContent="Nouvelle note";
  $("note-save").textContent="Enregistrer";
  $("note-cancel").classList.add("hidden");
}

function startEditNote(n){
  editingNoteId=n.id;
  $("note-title").value=n.title;
  $("note-body").value=n.body;
  $("note-scope").value=n.scope;
  /* Une note partagée écrite par un autre admin reste partagée : seul son auteur peut la rendre personnelle. */
  $("note-scope").disabled=n.scope==="shared"&&!!currentUser&&n.owner_id!==currentUser.id;
  $("note-form-title").textContent="Modifier la note";
  $("note-save").textContent="Enregistrer les modifications";
  $("note-cancel").classList.remove("hidden");
  $("note-form").scrollIntoView({block:"start"});
  $("note-title").focus();
}

async function copyNote(n){
  try{
    await navigator.clipboard.writeText(n.body||n.title);
    toast("Texte copié.");
  }catch(err){
    toast("Copie impossible : sélectionnez le texte à la main.");
  }
}

async function deleteNote(n){
  const warn=n.scope==="shared"?"\n\nCette note est partagée : les autres administrateurs ne la verront plus.":"";
  if(!confirm(`Supprimer définitivement la note « ${n.title} » ?${warn}\n\nCette action est irréversible.`))return;
  const {data,error}=await sb.from("admin_notes").delete().eq("id",n.id).select("id");
  if(error)return toast(error.message);
  if(!data||!data.length)return toast("Suppression refusée ou note déjà supprimée.");
  if(editingNoteId===n.id)resetNoteForm();
  toast("Note supprimée.");
  await loadNotes();
}

$("note-form").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!isAdmin()||!ensureUser())return;
  const title=$("note-title").value.trim();
  const body=$("note-body").value;
  const scope=$("note-scope").value;
  if(title.length<1||title.length>120)return toast("Le titre doit faire entre 1 et 120 caractères.");
  if(body.length>5000)return toast("Le texte dépasse 5000 caractères.");
  if(scope!=="shared"&&scope!=="personal")return;
  const button=$("note-save");
  button.disabled=true;
  try{
    const result=editingNoteId
      ? await sb.from("admin_notes").update({title,body,scope}).eq("id",editingNoteId).select("id")
      : await sb.from("admin_notes").insert({title,body,scope,owner_id:currentUser.id}).select("id");
    if(result.error)return toast(result.error.message);
    if(!result.data||!result.data.length)return toast("Modification refusée : la note n'existe plus ou ne vous appartient pas.");
    toast(editingNoteId?"Note modifiée.":"Note enregistrée.");
    resetNoteForm();
    await loadNotes();
  }finally{
    button.disabled=false;
  }
});

$("notes-list").addEventListener("click",e=>{
  const button=e.target.closest("button[data-action]");
  if(!button||!isAdmin())return;
  const n=adminNotes.find(x=>x.id===button.dataset.id);
  if(!n)return;
  const action=button.dataset.action;
  if(action==="copy")copyNote(n);
  else if(action==="edit")startEditNote(n);
  else if(action==="delete")deleteNote(n);
});

$("note-cancel").addEventListener("click",resetNoteForm);
$("note-filter").addEventListener("change",renderNotes);

/* ---- Invitations : liens personnels à usage unique ----
   Le secret du lien n'est affiché qu'une fois (au moment de la création) : la base ne garde que son empreinte.
   Les fonctions SQL vérifient côté serveur que la personne est administrateur. */
let invitations=[];

const INVITE_STATUS={pending:"En attente",used:"Utilisé",revoked:"Révoqué",expired:"Expiré"};

function inviteLinkFor(token){
  return new URL("invitation.html",location.href).href.split("#")[0]+"#"+token;
}

async function loadInvitations(){
  $("invites-error").textContent="";
  const {data,error}=await sb.rpc("admin_list_invitations");
  if(error){
    invitations=[];
    $("invites-error").textContent="Impossible de charger les invitations : "+error.message;
  }else{
    invitations=data||[];
  }
  renderInvitations();
}

function renderInvitations(){
  $("invites-count").textContent=`${invitations.length} lien(s)`;
  $("invites-list").innerHTML=invitations.map(i=>{
    const kind=i.member_id?"Réinitialisation":"Nouveau membre";
    const when=i.status==="pending"?"valable jusqu'au "+frDate(i.expires_at):"créé le "+frDate(i.created_at);
    const by=i.created_by_nickname?" · par "+esc(i.created_by_nickname):"";
    const revoke=i.status==="pending"?`<button class="text-button danger" type="button" data-action="revoke" data-id="${esc(i.id)}">Révoquer</button>`:"";
    return `<div class="invite-item"><div class="invite-item-main"><span class="member-name">${esc(i.nickname)}</span> <span class="role-tag">${kind}</span> <span class="invite-status ${esc(i.status)}">${esc(INVITE_STATUS[i.status]||i.status)}</span><div class="muted">${when}${by}</div></div>${revoke}</div>`;
  }).join("")||'<p class="muted">Aucun lien créé pour le moment.</p>';
}

async function createInvitation(nickname,memberId,label){
  if(!isAdmin()||!ensureUser())return;
  const button=$("invite-create");
  button.disabled=true;
  try{
    const {data,error}=await sb.rpc("admin_create_invitation",{p_nickname:nickname,p_member_id:memberId,p_days:7});
    if(error)return toast(error.message);
    if(typeof data!=="string"||!/^[0-9a-f]{64}$/.test(data))return toast("Réponse inattendue du serveur.");
    $("invite-result-title").textContent=memberId?`Lien de réinitialisation pour « ${label} »`:`Lien d'invitation pour « ${label} »`;
    $("invite-link").value=inviteLinkFor(data);
    $("invite-result").classList.remove("hidden");
    showTab("invites");
    $("invite-link").focus();
    $("invite-link").select();
    toast("Lien créé. Copiez-le maintenant.");
    await loadInvitations();
  }finally{
    button.disabled=false;
  }
}

async function revokeInvitation(id){
  const i=invitations.find(x=>x.id===id);
  if(!i)return;
  if(!confirm(`Révoquer le lien destiné à « ${i.nickname} » ?\n\nIl ne fonctionnera plus.`))return;
  const {error}=await sb.rpc("admin_revoke_invitation",{p_id:id});
  if(error)return toast(error.message);
  toast("Lien révoqué.");
  await loadInvitations();
}

$("invite-form").addEventListener("submit",e=>{
  e.preventDefault();
  const nickname=$("invite-nickname").value.trim();
  if(nickname.length<2||nickname.length>32||/[<>]/.test(nickname))return toast("Pseudonyme invalide (2 à 32 caractères, sans < ni >).");
  createInvitation(nickname,null,nickname).then(()=>{if($("invite-link").value)$("invite-nickname").value=""});
});

$("invite-copy").addEventListener("click",async()=>{
  const value=$("invite-link").value;
  if(!value)return;
  try{
    await navigator.clipboard.writeText(value);
    toast("Lien copié.");
  }catch(err){
    $("invite-link").select();
    toast("Copie impossible : le lien est sélectionné, faites Ctrl+C.");
  }
});

$("invites-list").addEventListener("click",e=>{
  const button=e.target.closest("button[data-action]");
  if(!button||!isAdmin())return;
  if(button.dataset.action==="revoke")revokeInvitation(button.dataset.id);
});

/* ---- Messages (contact et bugs) : visibles par le seul propriétaire du site ---- */
let ownerMessages=[];
async function loadMessages(){
  const {data:owner}=await sb.rpc("is_owner");
  $("tab-messages").classList.toggle("hidden",owner!==true);
  if(owner!==true){$("messages-list").innerHTML="";return}
  const {data,error}=await sb.rpc("owner_list_messages");
  $("messages-error").textContent=error?"Impossible de charger les messages : "+error.message:"";
  if(error)return;
  const list=data||[];
  $("tab-messages").textContent=list.length?`Messages (${list.length})`:"Messages";
  ownerMessages=list;
  $("messages-list").innerHTML=list.map(m=>{
    const who=m.author_id?`Membre : <a href="profil.html#${esc(m.author_id)}">${esc(m.author)}</a>`:"Visiteur";
    const git=/^https:\/\/github\.com\//.test(m.github_url||"")?` · <a href="${esc(m.github_url)}" target="_blank" rel="noopener">GitHub</a>`:(m.kind==="bug"?" · non publié sur GitHub":"");
    return `<div class="invite-item"><div class="invite-item-main"><span class="role-tag">${m.kind==="bug"?"Bug":"Contact"}</span> <span class="muted">${who} · ${esc(new Date(m.created_at).toLocaleDateString("fr-FR",{day:"numeric",month:"long"}))}${git}</span>`
    +`<div style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.body)}</div>${m.reply_to?`<div class="muted">Répondre à : ${esc(m.reply_to)}</div>`:""}`
    +`${m.reply?`<div class="muted" style="white-space:pre-wrap">Ta réponse : ${esc(m.reply)}</div>`:""}</div>`
    +`<div>${m.author_id?`<button class="text-button" type="button" data-action="reply" data-id="${esc(m.id)}">Répondre</button> `:""}`
    +`<button class="text-button danger" type="button" data-action="remove" data-id="${esc(m.id)}">Supprimer</button></div></div>`;
  }).join("")||'<p class="muted">Aucun message.</p>';
}
$("messages-list").addEventListener("click",async e=>{
  const button=e.target.closest("button[data-action]");
  const m=button&&ownerMessages.find(x=>x.id===button.dataset.id);
  if(!m)return;
  let result;
  if(button.dataset.action==="reply"){
    const text=prompt(`Réponse à « ${m.author} » :`,m.reply||"");
    if(text===null||!text.trim())return;
    result=await sb.rpc("owner_reply",{p_id:m.id,p_reply:text.trim()});
  }else{
    if(!confirm("Supprimer ce message ?\n\nLe membre ne verra plus ta réponse. Un bug déjà publié reste sur GitHub."))return;
    result=await sb.rpc("owner_delete_message",{p_id:m.id});
  }
  if(result.error)return toast(result.error.message);
  if(button.dataset.action==="reply")toast("Réponse envoyée.");
  await loadMessages();
});
$("tab-messages").addEventListener("click",()=>showTab("messages"));

/* ---- Demandes de compte : accepter ou refuser ----
   Les fonctions SQL vérifient côté serveur que la personne est administrateur. */
let accountRequests=[];

async function loadRequests(){
  if(!isAdmin())return;
  const {data,error}=await sb.rpc("admin_list_requests");
  $("requests-error").textContent=error?"Impossible de charger les demandes : "+error.message:"";
  if(error)return;
  accountRequests=data||[];
  const n=accountRequests.length;
  $("tab-requests").textContent=n?`Demandes (${n})`:"Demandes";
  $("requests-count").textContent=`${n} en attente`;
  $("requests-list").innerHTML=accountRequests.map(r=>
    `<div class="invite-item"><div class="invite-item-main"><span class="member-name">${esc(r.nickname)}</span><div class="muted">« ${esc(r.message)} » · ${esc(new Date(r.created_at).toLocaleDateString("fr-FR",{day:"numeric",month:"long"}))}</div></div>`
    +`<div><button class="text-button" type="button" data-action="accept" data-id="${esc(r.user_id)}">Accepter</button> `
    +`<button class="text-button danger" type="button" data-action="refuse" data-id="${esc(r.user_id)}">Refuser</button></div></div>`
  ).join("")||'<p class="muted">Aucune demande en attente.</p>';
}

$("requests-list").addEventListener("click",async e=>{
  const button=e.target.closest("button[data-action]");
  if(!button||!isAdmin())return;
  const r=accountRequests.find(x=>x.user_id===button.dataset.id);
  if(!r)return;
  const accept=button.dataset.action==="accept";
  if(!confirm(accept?`Accepter « ${r.nickname} » ?`:`Refuser la demande de « ${r.nickname} » ?`))return;
  button.disabled=true;
  const {error}=await sb.rpc(accept?"admin_accept_request":"admin_refuse_request",{p_user:r.user_id});
  if(error){button.disabled=false;return toast(error.message)}
  toast(accept?"Compte accepté.":"Demande refusée.");
  await loadAdminData();
});

/* ---- Sondages : création, modification, brouillons, duplication, suppression ----
   Les droits sont imposés par le serveur (règles de sécurité) ; un garde-fou en base interdit de modifier
   les choix d'un sondage qui a déjà reçu des votes. */
const POLL_MODE_LABELS={after_vote:"Visibles après le vote",after_close:"Masqués jusqu'à la clôture",always:"Toujours visibles"};
const POLL_STATE_LABELS={draft:"Brouillon",open:"Ouvert",closed:"Clos"};
let adminPolls=[];
let pollOverview={};
let editingPollId=null;

function pollEnded(p){return !!p.ends_at&&new Date(p.ends_at).getTime()<=Date.now()}
function pollState(p){return p.draft?"draft":(p.active&&!pollEnded(p)?"open":"closed")}
function pollVotes(p){return (pollOverview[p.id]||{}).total||0}
function frDateTime(value){return new Date(value).toLocaleString("fr-FR",{day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"})}
function toLocalInput(iso){
  const d=new Date(iso),pad=n=>String(n).padStart(2,"0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function loadAdminPolls(){
  $("polls-error").textContent="";
  const [pollsRes,overviewRes]=await Promise.all([
    sb.from("polls").select("id,question,description,options,active,draft,ends_at,results_mode,created_by,created_at").order("created_at",{ascending:false}),
    sb.rpc("poll_overview")
  ]);
  if(pollsRes.error||overviewRes.error){
    adminPolls=[];pollOverview={};
    $("polls-error").textContent="Impossible de charger les sondages : "+(pollsRes.error||overviewRes.error).message;
  }else{
    adminPolls=pollsRes.data||[];
    pollOverview={};
    (overviewRes.data||[]).forEach(o=>{pollOverview[o.poll_id]=o});
  }
  renderAdminPolls();
}

function renderAdminPolls(){
  $("polls-count").textContent=`${adminPolls.length} sondage(s)`;
  $("polls-admin-list").innerHTML=adminPolls.map(p=>{
    const state=pollState(p),votes=pollVotes(p);
    const by=p.created_by?ownerName(p.created_by):"un ancien administrateur";
    const end=p.ends_at?` · ${pollEnded(p)?"fin le ":"se termine le "}${esc(frDateTime(p.ends_at))}`:"";
    const main=state==="draft"
      ? `<button class="text-button" type="button" data-action="publish" data-id="${esc(p.id)}">Publier</button>`
      : state==="open"
        ? `<button class="text-button" type="button" data-action="close" data-id="${esc(p.id)}">Clôturer</button>`
        : `<button class="text-button" type="button" data-action="reopen" data-id="${esc(p.id)}">Rouvrir</button>`;
    return `<div class="poll-admin-item"><div class="poll-admin-main"><span class="member-name">${esc(p.question)}</span> <span class="poll-state ${state}">${esc(POLL_STATE_LABELS[state])}</span>`
      +`<div class="muted">${votes} vote(s) · résultats ${esc((POLL_MODE_LABELS[p.results_mode]||"").toLowerCase())} · créé par ${esc(by)} le ${frDate(p.created_at)}${end}</div>`
      +`<div class="poll-admin-actions"><button class="text-button" type="button" data-action="edit" data-id="${esc(p.id)}">Modifier</button>${main}`
      +`<button class="text-button" type="button" data-action="duplicate" data-id="${esc(p.id)}">Dupliquer</button>`
      +`<button class="text-button danger" type="button" data-action="delete" data-id="${esc(p.id)}">Supprimer</button></div></div></div>`;
  }).join("")||'<p class="muted">Aucun sondage pour le moment.</p>';
}

function resetPollForm(){
  editingPollId=null;
  $("poll-form").reset();
  $("pf-options").disabled=false;
  $("pf-options-note").classList.add("hidden");
  $("poll-form-title").textContent="Nouveau sondage";
  $("pf-save").textContent="Enregistrer";
  $("pf-cancel").classList.add("hidden");
}

function startEditPoll(p){
  editingPollId=p.id;
  $("pf-question").value=p.question;
  $("pf-description").value=p.description||"";
  $("pf-options").value=(p.options||[]).join("\n");
  const locked=pollVotes(p)>0;
  $("pf-options").disabled=locked;
  $("pf-options-note").classList.toggle("hidden",!locked);
  $("pf-ends").value=p.ends_at?toLocalInput(p.ends_at):"";
  $("pf-mode").value=POLL_MODE_LABELS[p.results_mode]?p.results_mode:"after_vote";
  $("pf-draft").checked=!!p.draft;
  $("poll-form-title").textContent="Modifier le sondage";
  $("pf-save").textContent="Enregistrer les modifications";
  $("pf-cancel").classList.remove("hidden");
  $("poll-form").scrollIntoView({block:"start"});
  $("pf-question").focus();
}

$("poll-form").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!isAdmin()||!ensureUser())return;
  const existing=editingPollId?adminPolls.find(x=>x.id===editingPollId):null;
  const locked=!!existing&&pollVotes(existing)>0;
  const question=$("pf-question").value.trim();
  const description=$("pf-description").value.trim();
  if(question.length<1||question.length>180)return toast("La question doit faire entre 1 et 180 caractères.");
  if(description.length>1000)return toast("La description dépasse 1000 caractères.");

  let options=null;
  if(!locked){
    options=$("pf-options").value.split("\n").map(x=>x.trim()).filter(Boolean);
    if(options.length<2||options.length>8)return toast("Proposez entre 2 et 8 choix, un par ligne.");
    if(options.some(o=>o.length>120))return toast("Un choix ne peut pas dépasser 120 caractères.");
    if(new Set(options.map(o=>o.toLowerCase())).size!==options.length)return toast("Deux choix sont identiques.");
  }

  let ends_at=null;
  const endsValue=$("pf-ends").value;
  if(endsValue){
    const d=new Date(endsValue);
    if(isNaN(d.getTime()))return toast("Date de fin invalide.");
    ends_at=d.toISOString();
    const changed=!existing||!existing.ends_at||new Date(existing.ends_at).getTime()!==d.getTime();
    if(changed&&d.getTime()<=Date.now())return toast("La date de fin doit être dans le futur.");
  }
  const mode=$("pf-mode").value;
  if(!POLL_MODE_LABELS[mode])return toast("Choisissez l'affichage des résultats.");
  const draft=$("pf-draft").checked;
  if(existing&&!existing.draft&&draft&&locked)return toast("Un sondage qui a déjà des votes ne peut pas repasser en brouillon.");

  const fields={question,description,results_mode:mode,ends_at,draft};
  if(options)fields.options=options;
  const button=$("pf-save");
  button.disabled=true;
  try{
    const result=existing
      ? await sb.from("polls").update(fields).eq("id",existing.id).select("id")
      : await sb.from("polls").insert({...fields,created_by:currentUser.id}).select("id");
    if(result.error)return toast(result.error.message);
    if(!result.data||!result.data.length)return toast("Enregistrement refusé : le sondage n'existe plus ou vous n'avez pas les droits.");
    toast(existing?"Sondage modifié.":(draft?"Brouillon enregistré.":"Sondage créé."));
    resetPollForm();
    await loadAdminPolls();
    await loadAdminData();
  }finally{
    button.disabled=false;
  }
});

async function updatePoll(id,fields,message){
  const {data,error}=await sb.from("polls").update(fields).eq("id",id).select("id");
  if(error)return toast(error.message);
  if(!data||!data.length)return toast("Action refusée : le sondage n'existe plus.");
  toast(message);
  await loadAdminData();
}

async function duplicatePoll(p){
  if(!ensureUser())return;
  const {data,error}=await sb.from("polls").insert({
    question:p.question,description:p.description||"",options:p.options,results_mode:p.results_mode,
    draft:true,active:true,ends_at:null,created_by:currentUser.id
  }).select("id");
  if(error)return toast(error.message);
  if(!data||!data.length)return toast("Duplication refusée.");
  toast("Copie créée en brouillon, sans aucun vote.");
  await loadAdminData();
}

async function deletePoll(p){
  const votes=pollVotes(p);
  if(votes>0){
    const typed=prompt(`Supprimer définitivement « ${p.question} » ?\n\nCela efface aussi ses ${votes} vote(s). Cette action est irréversible.\n\nPour confirmer, tapez SUPPRIMER`);
    if(typed===null)return;
    if(typed.trim().toUpperCase()!=="SUPPRIMER")return toast("Texte incorrect : suppression annulée.");
  }else if(!confirm(`Supprimer définitivement « ${p.question} » ?\n\nCette action est irréversible.`)){
    return;
  }
  const {data,error}=await sb.from("polls").delete().eq("id",p.id).select("id");
  if(error)return toast(error.message);
  if(!data||!data.length)return toast("Suppression refusée ou sondage déjà supprimé.");
  if(editingPollId===p.id)resetPollForm();
  toast("Sondage supprimé.");
  await loadAdminData();
}

$("polls-admin-list").addEventListener("click",e=>{
  const button=e.target.closest("button[data-action]");
  if(!button||!isAdmin())return;
  const p=adminPolls.find(x=>x.id===button.dataset.id);
  if(!p)return;
  const action=button.dataset.action;
  if(action==="edit")startEditPoll(p);
  else if(action==="duplicate")duplicatePoll(p);
  else if(action==="delete")deletePoll(p);
  else if(action==="publish"){
    if(pollEnded(p))return toast("La date de fin est dépassée : modifiez-la avant de publier.");
    updatePoll(p.id,{draft:false},"Sondage publié.");
  }else if(action==="close"){
    if(!confirm(`Clôturer « ${p.question} » ?\n\nLes membres ne pourront plus voter et les résultats seront dévoilés.`))return;
    updatePoll(p.id,{active:false},"Sondage clôturé.");
  }else if(action==="reopen"){
    if(pollEnded(p))return toast("La date de fin est dépassée : modifiez ou effacez la date avant de rouvrir.");
    updatePoll(p.id,{active:true},"Sondage rouvert.");
  }
});
$("pf-cancel").addEventListener("click",resetPollForm);

$("tab-stats").addEventListener("click",()=>showTab("stats"));
$("tab-members").addEventListener("click",()=>showTab("members"));
$("tab-notes").addEventListener("click",()=>showTab("notes"));
$("tab-invites").addEventListener("click",()=>showTab("invites"));
$("tab-polls").addEventListener("click",()=>showTab("polls"));
$("tab-requests").addEventListener("click",()=>showTab("requests"));
$("refresh").addEventListener("click",()=>{if(isAdmin())loadAdminData()});
$("member-search").addEventListener("input",()=>{if(adminData)renderMembers()});

/* Appelé par common.js après une connexion ou une déconnexion. */
window.pageRefresh=()=>{
  const ok=isAdmin();
  $("admin-gate").classList.toggle("hidden",ok);
  $("admin-app").classList.toggle("hidden",!ok);
  if(ok){loadAdminData()}
  else{
    adminData=null;
    openJournals.clear();
    $("members-list").innerHTML="";
    adminNotes=[];
    resetNoteForm();
    $("notes-list").innerHTML="";
    invitations=[];
    $("invites-list").innerHTML="";
    $("invite-link").value="";
    $("invite-result").classList.add("hidden");
    adminPolls=[];pollOverview={};
    resetPollForm();
    $("polls-admin-list").innerHTML="";
    $("admin-gate-text").textContent="Cette page est réservée aux administrateurs. Connectez-vous avec « Accès admin » en bas de page.";
  }
};
sessionReady.then(()=>window.pageRefresh());
