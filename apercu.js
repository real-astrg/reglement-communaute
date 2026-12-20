/* Brain Not Found : aperçu du règlement en document, prêt à imprimer ou à enregistrer en PDF.
   Lit uniquement les articles, qui sont publics. Rien n'est modifié ni enregistré. */
function longDate(){
  return new Date().toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric"});
}

async function loadDocument(){
  const box=$("doc");
  if(!requireConfig()){box.innerHTML='<p class="muted">Le site n\'est pas configuré.</p>';return}
  const {data,error}=await sb.from("articles").select("id,number,title,body").order("number");
  if(error){box.innerHTML=`<p class="error">${esc(error.message)}</p>`;return}
  const articles=data||[];
  if(!articles.length){box.innerHTML='<p class="muted">Aucun article publié.</p>';return}

  const cover=`<header class="doc-cover"><div class="doc-brand">BRAIN NOT FOUND</div><h1>Règlement de la communauté</h1><div class="doc-rule"></div><p class="doc-date">Document généré le ${esc(longDate())}</p></header>`;
  const toc=`<nav class="doc-toc"><h2>Sommaire</h2><ol>${articles.map(a=>`<li><a href="#doc-article-${esc(a.id)}"><span class="doc-toc-number">${esc(a.number)}</span>${esc(a.title)}</a></li>`).join("")}</ol></nav>`;
  const body=articles.map(a=>`<section class="doc-article" id="doc-article-${esc(a.id)}"><div class="doc-article-number">ARTICLE ${esc(a.number)}</div><h2>${esc(a.title)}</h2><div class="doc-article-body">${esc(a.body)}</div></section>`).join("");
  box.innerHTML=cover+toc+`<div class="doc-articles">${body}</div>`;
}

$("print-button").addEventListener("click",()=>window.print());
loadDocument();
