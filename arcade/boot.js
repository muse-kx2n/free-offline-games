/* Free Offline Games boot guard vqa1 — error surface, never silent blank. */
(function(){var V="qa1";window.__gameBootVersion=V;
function show(msg){if(document.getElementById("boot-error"))return;var d=document.createElement("div");d.id="boot-error";
d.setAttribute("style","position:fixed;inset:auto 12px 12px 12px;z-index:99999;background:#2a0f14;color:#ffe9ec;border:1px solid #ff7a8a;border-radius:14px;padding:14px;font:14px system-ui;box-shadow:0 10px 30px rgba(0,0,0,.6)");
d.innerHTML="<b>⚠ This game hit a snag.</b><br><span></span><br><button style='margin-top:10px;padding:10px 16px;border:0;border-radius:999px;font-weight:800'>↻ Reload game</button> <a href='../arcade/' style='color:#ffd98a;font-weight:700'>← All games</a>";
d.querySelector("span").textContent=String(msg||"Unknown error").slice(0,240);
d.querySelector("button").onclick=function(){location.reload()};
(document.body||document.documentElement).appendChild(d);}
window.addEventListener("error",function(e){if(e&&e.message)show(e.message);},true);
window.addEventListener("unhandledrejection",function(e){show(e&&e.reason&&e.reason.message||e&&e.reason);});
var s=document.createElement("style");s.textContent="html{touch-action:manipulation}body{overscroll-behavior:none}";
(document.head||document.documentElement).appendChild(s);
window.addEventListener("load",function(){setTimeout(function(){if(!document.getElementById("boot-error"))window.__gameBootOk=true;},400);});
setTimeout(function(){if(!window.__gameBootOk&&document.readyState!=="complete")show("Still loading after 10s — check connection, then reload.");},10000);
})();
