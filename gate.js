/* Brain Not Found : mode maintenance.
   Ce fichier est chargé tout en haut de chaque page. Tant que ACTIVE vaut true, un visiteur
   qui n'a pas d'accès est envoyé vers maintenance.html.
   POUR TERMINER LA MAINTENANCE : remplacer true par false sur la ligne ci-dessous, rien d'autre. */
(function(){
  "use strict";
  var ACTIVE=false;

  var KEY="bnf_pass";
  var base="/";
  try{base=new URL(".",document.currentScript.src).pathname}catch(e){}

  function has(){
    try{if(document.cookie.split("; ").indexOf(KEY+"=1")>-1)return true}catch(e){}
    try{if(sessionStorage.getItem(KEY)==="1")return true}catch(e){}
    return false;
  }

  function grant(){
    /* Cookie de session : valable dans tous les onglets, effacé à la fermeture du navigateur. */
    try{document.cookie=KEY+"=1; path="+base+"; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"")}catch(e){}
    try{sessionStorage.setItem(KEY,"1")}catch(e){}
  }

  window.BNF={active:ACTIVE,base:base,has:has,grant:grant};

  if(!ACTIVE||has())return;
  if(/\/maintenance(\.html)?\/?$/.test(location.pathname))return;

  /* On cache la page tout de suite pour éviter tout éclair de contenu, puis on redirige. */
  try{
    var hide=document.createElement("style");
    hide.textContent="html{visibility:hidden}";
    document.head.appendChild(hide);
  }catch(e){}
  var next=location.pathname+location.search+location.hash;
  location.replace(base+"maintenance.html?next="+encodeURIComponent(next));
})();
