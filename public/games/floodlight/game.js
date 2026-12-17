(()=>{var Rs={role:"GK",x:1.8,z:0},Jn={"2-3-1":{label:"2-3-1",blurb:"Two at the back, a midfield three and a lone striker: the balanced shape.",numbers:[1,3,2,7,8,11,9],slots:[Rs,{role:"LB",x:15,z:-10},{role:"RB",x:15,z:10},{role:"LM",x:30,z:-14},{role:"CM",x:27,z:0},{role:"RM",x:30,z:14},{role:"ST",x:44,z:0}]},"3-2-1":{label:"3-2-1",blurb:"A back three behind two wide shuttlers: hard to break down, quick to spring.",numbers:[1,3,2,7,5,11,9],slots:[Rs,{role:"LB",x:13,z:-12},{role:"RB",x:13,z:12},{role:"LM",x:29,z:-10},{role:"CB",x:10,z:0},{role:"RM",x:29,z:10},{role:"ST",x:44,z:0}]},"2-2-2":{label:"2-2-2",blurb:"Two strikers to press their back line and attack every cross.",numbers:[1,3,2,7,10,11,9],slots:[Rs,{role:"LB",x:15,z:-9},{role:"RB",x:15,z:9},{role:"LM",x:29,z:-13},{role:"ST",x:41,z:-5},{role:"RM",x:29,z:13},{role:"ST",x:43,z:5}]},"3-1-2":{label:"3-1-2",blurb:"A back three, one holding midfielder and a strike pair through the middle.",numbers:[1,3,2,5,8,10,9],slots:[Rs,{role:"LB",x:13,z:-12},{role:"RB",x:13,z:12},{role:"CB",x:10,z:0},{role:"CM",x:27,z:0},{role:"ST",x:42,z:-6},{role:"ST",x:42,z:6}]}},Cs=Object.keys(Jn),jh=n=>n==="LB"||n==="RB"||n==="CB";var qh={balanced:{label:"All-rounders",pace:1,press:1,shoot:0,tactic:1},pace:{label:"Counter-attack pace",pace:1.05,press:.85,shoot:.03,tactic:1},power:{label:"Long shots & power",pace:.97,press:1.15,shoot:.08,tactic:1},press:{label:"Relentless high press",pace:1,press:1.4,shoot:0,tactic:2},wall:{label:"Patient, sits deep",pace:.98,press:.7,shoot:0,tactic:1}},tt=[{id:"lanterns",name:"Harbour Lanterns",short:"HBL",display:"LANTERNS",style:"balanced",formation:"2-3-1",rating:78,pattern:"hoop",shirt:"#ff5a1f",shirtTrim:"#ffd23f",shorts:"#1b2440",socks:"#ff5a1f",keeper:"#f7e733",ring:"#ff7a2f",fans:["#ff5a1f","#ffd23f","#1b2440","#ffffff"],chants:["LIGHT THE HARBOUR","ORANGE TIDE \xB7 EST 1911","WE ARE THE LANTERNS"],players:["Okafor","Brannigan","Vesely","Tamura","Quill","Marchetti","Adeyemi","Lund","Ferro"]},{id:"kestrels",name:"Northgate Kestrels",short:"NGK",display:"KESTRELS",style:"balanced",formation:"2-3-1",rating:77,pattern:"sash",shirt:"#19c3d6",shirtTrim:"#ffffff",shorts:"#f4f7fb",socks:"#0e5a7a",keeper:"#b04dff",ring:"#3fe0f0",fans:["#19c3d6","#ffffff","#0e5a7a","#9df3ff"],chants:["KESTRELS FLY HIGH","NORTHGATE TILL DAWN","TALONS OUT"],players:["Haldane","Ibarra","Kowal","Seo","Drummond","Achebe","Lindqvist","Navarro","Poole"]},{id:"foundry",name:"Ironbridge Foundry",short:"IBF",display:"FOUNDRY",style:"power",formation:"3-2-1",rating:76,pattern:"stripes",shirt:"#c8102e",shirtTrim:"#1a1a1a",shorts:"#1a1a1a",socks:"#c8102e",keeper:"#39e07a",ring:"#ff3b4f",fans:["#c8102e","#1a1a1a","#ffffff","#ff6b6b"],chants:["FORGED IN IRONBRIDGE","RED HOT \xB7 EST 1898","WE ARE THE FOUNDRY"],players:["Ruddock","Esposito","Mbeki","Varga","Thorne","Castell","Obi","Hartigan","Wexley"]},{id:"herons",name:"Saltmarsh Herons",short:"SMH",display:"HERONS",style:"wall",formation:"3-2-1",rating:74,pattern:"halves",shirt:"#f4f4f0",shirtTrim:"#1d3c78",shorts:"#1d3c78",socks:"#f4f4f0",keeper:"#ff8c1a",ring:"#9fc4ff",fans:["#f4f4f0","#1d3c78","#9fc4ff","#ffffff"],chants:["SALTMARSH STANDS TALL","THE MARSH WALL","HERONS NEVER FOLD"],players:["Pembury","Aldana","Fiske","Yamada","Corrigan","Lessard","Mwangi","Brodie","Halloran"]},{id:"miners",name:"Copperhill Miners",short:"CHM",display:"MINERS",style:"press",formation:"2-2-2",rating:75,pattern:"hoop",shirt:"#22201e",shirtTrim:"#e0a526",shorts:"#e0a526",socks:"#22201e",keeper:"#2fd5ff",ring:"#ffc43a",fans:["#22201e","#e0a526","#ffffff","#7a5a14"],chants:["DIG DEEP COPPERHILL","BLACK & GOLD FOREVER","WE ARE THE MINERS"],players:["Gallacher","Rios","Dunmore","Petrakis","Oyelaran","Kemp","Sandoval","Whitlow","Bauer"]},{id:"rovers",name:"Duskvale Rovers",short:"DVR",display:"ROVERS",style:"pace",formation:"2-2-2",rating:73,pattern:"sash",shirt:"#6a2fb8",shirtTrim:"#ffd23f",shorts:"#2a1450",socks:"#6a2fb8",keeper:"#f0f0f0",ring:"#a46bff",fans:["#6a2fb8","#ffd23f","#2a1450","#d8c2ff"],chants:["DUSKVALE AFTER DARK","ROVERS ON THE RUN","PURPLE NIGHTS"],players:["Ashdown","Moreau","Kiprono","Lyle","Fontaine","Rasmussen","Eze","Tolland","Varela"]},{id:"embers",name:"Ember Street Athletic",short:"ESA",display:"EMBERS",style:"power",formation:"3-1-2",rating:72,pattern:"stripes",shirt:"#ff3d8b",shirtTrim:"#2b0f2a",shorts:"#2b0f2a",socks:"#ff3d8b",keeper:"#c6ff3a",ring:"#ff70ad",fans:["#ff3d8b","#2b0f2a","#ffffff","#ffb3d1"],chants:["EMBER STREET ON FIRE","FAN THE FLAMES","PINK & PROUD \xB7 EST 1920"],players:["Blackwood","Nunez","Ferreira","Halvorsen","Odhiambo","Prentice","Takeda","Lomax","Dragan"]},{id:"wanderers",name:"Westpier Wanderers",short:"WPW",display:"WANDERERS",style:"pace",formation:"2-3-1",rating:71,pattern:"halves",shirt:"#ffe23a",shirtTrim:"#1f4fd1",shorts:"#1f4fd1",socks:"#ffe23a",keeper:"#e8384f",ring:"#fff07a",fans:["#ffe23a","#1f4fd1","#ffffff","#fff6b0"],chants:["WESTPIER WANDERERS","YELLOW SEA ROAR","WALK ON THE PIER"],players:["Calloway","Ortega","Szabo","Nakamura","Ellery","Bassey","Quintero","Marsh","Delacroix"]},{id:"mariners",name:"Southdock Mariners",short:"SDM",display:"MARINERS",style:"wall",formation:"3-2-1",rating:70,pattern:"hoop",shirt:"#17295a",shirtTrim:"#ffffff",shorts:"#ffffff",socks:"#17295a",keeper:"#ffb020",ring:"#5b86ff",fans:["#17295a","#ffffff","#5b86ff","#c9d6ff"],chants:["SOUTHDOCK SETS SAIL","NAVY & WHITE ARMY","MARINERS ON THE TIDE"],players:["Kerrigan","Abara","Sully","Lindgren","Moffat","Duarte","Okoro","Pryce","Haugen"]},{id:"royals",name:"Kingsmoor Royals",short:"KMR",display:"ROYALS",style:"press",formation:"2-2-2",rating:74,pattern:"stripes",shirt:"#2448c9",shirtTrim:"#ffffff",shorts:"#ffffff",socks:"#2448c9",keeper:"#ff5ac8",ring:"#5c7dff",fans:["#2448c9","#ffffff","#ffd23f","#a9bbff"],chants:["KINGSMOOR CROWN","ROYAL BLUE ARMY","LONG LIVE THE ROYALS"],players:["Whitcombe","Sorensen","Adebayo","Kovac","Laurent","Mbatha","Rourke","Iwata","Benning"]},{id:"comets",name:"Brackenford Comets",short:"BFC",display:"COMETS",style:"pace",formation:"3-1-2",rating:72,pattern:"sash",shirt:"#7d1733",shirtTrim:"#8fd3ff",shorts:"#ffffff",socks:"#7d1733",keeper:"#3cff9a",ring:"#e0406a",fans:["#7d1733","#8fd3ff","#ffffff","#d9809a"],chants:["BRACKENFORD BURNS","CLARET & SKY","COMETS ON THE RISE"],players:["Faulkner","Ruiz","Okonjo","Strand","Delaney","Moreno","Asante","Kirby","Volkov"]},{id:"swifts",name:"Cloudhaven Swifts",short:"CHS",display:"SWIFTS",style:"balanced",formation:"2-3-1",rating:73,pattern:"halves",shirt:"#7cc6f2",shirtTrim:"#14305a",shorts:"#14305a",socks:"#7cc6f2",keeper:"#ff6a3d",ring:"#a8dcff",fans:["#7cc6f2","#14305a","#ffffff","#d4efff"],chants:["CLOUDHAVEN FLIES","SKY BLUE SKIES","SWIFT AS THE WIND"],players:["Penhallow","Diallo","Marek","Sato","Gilchrist","Aguilar","Nwosu","Tierney","Holm"]},{id:"granite",name:"Quarrytown Granite",short:"QTG",display:"GRANITE",style:"wall",formation:"3-2-1",rating:70,pattern:"stripes",shirt:"#9aa3ad",shirtTrim:"#1b1d21",shorts:"#1b1d21",socks:"#9aa3ad",keeper:"#ffdf2e",ring:"#c9d1da",fans:["#9aa3ad","#1b1d21","#ffffff","#5d646d"],chants:["QUARRYTOWN ROCK","SET IN STONE \xB7 EST 1902","GRANITE WALL"],players:["Blackett","Novak","Osei","Crane","Fairburn","Lucero","Mensah","Dorsey","Kask"]},{id:"badgers",name:"Oakhurst Badgers",short:"OKB",display:"BADGERS",style:"power",formation:"3-1-2",rating:69,pattern:"hoop",shirt:"#7a4a24",shirtTrim:"#f2e3c6",shorts:"#f2e3c6",socks:"#7a4a24",keeper:"#4de1ff",ring:"#c98a52",fans:["#7a4a24","#f2e3c6","#ffffff","#b07a4a"],chants:["OAKHURST DIGS IN","BROWN & CREAM FOREVER","BADGERS BITE BACK"],players:["Hollins","Ferraz","Achterberg","Ngata","Coulter","Ishikawa","Bamford","Rhee","Salo"]},{id:"corsairs",name:"Tidewell Corsairs",short:"TWC",display:"CORSAIRS",style:"pace",formation:"2-2-2",rating:71,pattern:"sash",shirt:"#0f8f8a",shirtTrim:"#111417",shorts:"#111417",socks:"#0f8f8a",keeper:"#ff9a2e",ring:"#2fd0c8",fans:["#0f8f8a","#111417","#ffffff","#7fe0da"],chants:["TIDEWELL RAIDERS","TEAL TIDE RISING","CORSAIRS AHOY"],players:["Trevelyan","Oduya","Brandt","Quaye","Linton","Serrano","Akande","Merriman","Falk"]},{id:"phoenix",name:"Marrowgate Phoenix",short:"MGP",display:"PHOENIX",style:"power",formation:"2-3-1",rating:75,pattern:"sash",shirt:"#f5f5f2",shirtTrim:"#d8232a",shorts:"#d8232a",socks:"#f5f5f2",keeper:"#2b2b2b",ring:"#ff5a5a",fans:["#f5f5f2","#d8232a","#ffb020","#ffffff"],chants:["MARROWGATE RISES","FROM THE ASHES","PHOENIX FLAME"],players:["Ashworth","Castillo","Ekdahl","Mabaso","Ritter","Vance","Ogunleye","Hartley","Zielinski"]}];function Gi(n){return qh[n.style]??qh.balanced}function Yh(n){return Jn[n.formation]??Jn["2-3-1"]}function $h(n){return(n+1)%tt.length}function Rt(n){let e=parseInt(n.shirt.slice(1),16);return .2126*(e>>16)+.7152*(e>>8&255)+.0722*(e&255)<60?n.shirtTrim:n.shirt}function Af(n,e){let t=parseInt(n.slice(1),16),i=parseInt(e.slice(1),16);return Math.hypot((t>>16)-(i>>16),(t>>8&255)-(i>>8&255),(t&255)-(i&255))}function Kh(n,e){return Af(n.shirt,e.shirt)>120?e:{...e,shirt:e.shirtTrim,shirtTrim:e.shirt,socks:e.shirtTrim,changeKit:!0}}var hn=["ROUND OF 16","QUARTER-FINAL","SEMI-FINAL","FINAL"],Rf=["R16","QF","SF","FINAL"];function Ps(n,e){let t=tt.map((r,s)=>s);for(let r=t.length-1;r>0;r--){let s=Math.floor(e.next()*(r+1));[t[r],t[s]]=[t[s],t[r]]}let i=[];for(let r=0;r<t.length;r+=2)i.push(Qh(t[r],t[r+1]));return{human:n,rounds:[i],round:0,champion:null,out:!1}}function Qh(n,e){return{a:n,b:e,ga:null,gb:null,pens:null,winner:null}}function Is(n){return n.out||n.champion!==null?null:n.rounds[n.round].find(e=>e.a===n.human||e.b===n.human)??null}function gi(n){let e=Is(n);return e?e.a===n.human?e.b:e.a:null}function Zh(n,e,t){let i=Math.min(2.6,Math.max(.4,1.35+(e-t)*.07)),r=0,s=Math.exp(-i),a=s,o=n.next();for(;o>a&&r<7;)r+=1,s*=i/r,a+=s;return r}function Cf(n,e,t){let i=a=>n.next()<.74+(tt[a].rating-75)*.006?1:0,r=0,s=0;for(let a=0;a<5;a++)r+=i(e),s+=i(t);for(;r===s;)r+=i(e),s+=i(t);return[r,s]}function eu(n,e,t,i){n.ga=e,n.gb=t,e===t&&(n.pens=Cf(i,n.a,n.b));let r=e>t||e===t&&n.pens[0]>n.pens[1];n.winner=r?n.a:n.b}function Ro(n,e,t){let i=tt[e].rating,r=tt[t].rating;return[Zh(n,i,r),Zh(n,r,i)]}function Pf(n,e){let[t,i]=Ro(e,n.a,n.b);eu(n,t,i,e)}function Jh(n,e){let t=n.rounds[n.round];for(let r of t)r.winner===null&&Pf(r,e);if(t.length===1){n.champion=t[0].winner;return}let i=[];for(let r=0;r<t.length;r+=2)i.push(Qh(t[r].winner,t[r+1].winner));n.rounds.push(i),n.round+=1}function Nr(n,e,t,i){let r=Is(n);if(!r)return null;let s=r.a===n.human;for(eu(r,s?e:t,s?t:e,i),r.winner!==n.human&&(n.out=!0),Jh(n,i);n.out&&n.champion===null;)Jh(n,i);return r}function tu(n){let e=[];return n.rounds.forEach((t,i)=>{let r=t.find(a=>(a.a===n.human||a.b===n.human)&&a.winner!==null);if(!r)return;let s=r.a===n.human;e.push({round:Rf[i],mine:s?r.ga:r.gb,theirs:s?r.gb:r.ga,opponent:s?r.b:r.a,pens:r.pens?s?r.pens:[r.pens[1],r.pens[0]]:null,won:r.winner===n.human})}),e}function Ls(n,e,t){let i=e.winner===n.human,r=tt[n.human].display,s=e.pens?` ON PENALTIES, ${Math.max(...e.pens)}\u2013${Math.min(...e.pens)}`:"";return i&&t===hn.length-1?`${r} WIN THE HARBOUR CUP${s}`:i?`${r} GO THROUGH TO THE ${hn[t+1]}${s}`:`${r} GO OUT${s}`}var St=.016666666666666666,F={length:68,width:42,halfLength:34,halfWidth:21,runoff:5,goalWidth:7.2,goalHeight:2.44,goalDepth:2.2,penaltyDepth:14,penaltyWidth:28,goalAreaDepth:5,goalAreaWidth:13,penaltySpot:10,centreRadius:7,lineWidth:.14},we={radius:.24,gravity:19.5,airDrag:.16,rollFriction:3.4,bounce:.52,spinCurve:.85,controlRange:.95,controlHeight:.9},mt={radius:.48,height:1.95,jogSpeed:6.3,sprintSpeed:9,accel:26,turnRate:11,dribbleSlow:.86,staminaMax:100,sprintDrain:15,recoverRate:6.5,tiredBelow:28,tackleRange:1.55,tackleCooldown:.9,slideDistance:3.4},en={passMin:9,passMax:24,shotMin:17,shotMax:33,chargeTime:.85,loftPassSpeed:15,receiveLock:.28},Tt={halfMinutes:45,realSecondsPerHalf:150,setPieceDelay:1.15,goalCelebration:3.6},vi=[{key:"park",label:"Deep Block",shift:-7,pressers:1,width:.82},{key:"balanced",label:"Balanced",shift:0,pressers:1,width:1},{key:"press",label:"High Press",shift:7,pressers:2,width:1.08}];var Ln={rookie:{label:"Rookie",blurb:"Slower legs, a shaky keeper and hardly a tackle: learn the keys.",keeper:.8,tackleRate:.5,shootBias:-.2,pace:.9},easy:{label:"Amateur",blurb:"A Sunday League side: beatable, but it punishes a loose pass.",keeper:.96,tackleRate:.9,shootBias:-.1,pace:.96},normal:{label:"Pro",blurb:"A sharp keeper and a side that presses and shoots on sight.",keeper:1.16,tackleRate:1.5,shootBias:0,pace:1},hard:{label:"Legend",blurb:"Quicker than you, tackling hard, a keeper who stops almost everything.",keeper:1.24,tackleRate:2.4,shootBias:.05,pace:1.05}};var Ue=(n,e,t)=>n<e?e:n>t?t:n,nu=(n,e,t)=>n+(e-n)*t;function Co(n,e){let t=e-n;for(;t>Math.PI;)t-=Math.PI*2;for(;t<-Math.PI;)t+=Math.PI*2;return t}var un=n=>n*F.halfLength,Ht=n=>-n*F.halfLength;function iu(n,e,t,i,r,s){let a=r-t,o=s-i,l=a*a+o*o||1,c=Ue(((n-t)*a+(e-i)*o)/l,0,1);return{distance:Math.hypot(n-(t+a*c),e-(i+o*c)),t:c}}function Vi(n,e,t){let i=Ht(n);return Math.abs(e-i)<=F.penaltyDepth&&Math.abs(t)<=F.penaltyWidth/2&&Math.sign(e-i)===n}var If=.07,Po=.62;function ru(){return{x:0,y:we.radius,z:0,vx:0,vy:0,vz:0,spin:0,roll:0,rollAxisX:0,rollAxisZ:1,owner:null,lastTouch:null,intended:null,kickLock:0,lockedKicker:null,inNet:!1,netHit:null,hitWoodwork:0}}function Lo(n,e,t){n.x=e,n.z=t,n.y=we.radius,n.vx=0,n.vy=0,n.vz=0,n.spin=0,n.owner=null,n.intended=null,n.inNet=!1,n.netHit=null}function Io(n,e,t,i,r,s,a){let o=r-e,l=s-t,c=a-i,h=o*o+l*l+c*c,d=((n.x-e)*o+(n.y-t)*l+(n.z-i)*c)/h;d=Math.max(0,Math.min(1,d));let u=e+o*d,p=t+l*d,m=i+c*d,g=n.x-u,f=n.y-p,v=n.z-m,y=Math.hypot(g,f,v),x=we.radius+If;if(y>=x||y===0)return!1;g/=y,f/=y,v/=y;let _=n.vx*g+n.vy*f+n.vz*v;return _>=0?!1:(n.vx-=(1+Po)*_*g,n.vy-=(1+Po)*_*f,n.vz-=(1+Po)*_*v,n.x=u+g*x,n.y=p+f*x,n.z=m+v*x,n.spin*=.3,!0)}function Lf(n){let e=F.goalWidth/2,t=F.goalHeight,i=!1;for(let r of[-1,1]){let s=r*F.halfLength;Math.abs(n.x-s)>1.2||(i=Io(n,s,0,-e,s,t,-e)||i,i=Io(n,s,0,e,s,t,e)||i,i=Io(n,s,t,-e,s,t,e)||i)}return i}function Uf(n){let e=Math.sign(n.x),t=e*F.halfLength,i=Math.max(0,Math.min(1,n.y/(F.goalHeight-.08))),r=t+e*(F.goalDepth-(F.goalDepth-1)*i),s=F.goalWidth/2-we.radius;if(Math.abs(n.x)<=F.halfLength+we.radius||Math.abs(n.z)>F.goalWidth/2+.3||n.y>F.goalHeight+.3)return;n.inNet=!0;let a=(o,l,c,h)=>{(!n.netHit||h>n.netHit.power)&&(n.netHit={x:o,y:l,z:c,power:h,side:e,age:0})};Math.abs(n.x)>Math.abs(r)-we.radius&&(a(n.x,n.y,n.z,Math.abs(n.vx)),n.x=r-e*we.radius,n.vx*=-.12,n.vz*=.4,n.vy*=.4),Math.abs(n.z)>s&&(a(n.x,n.y,n.z,Math.abs(n.vz)),n.z=Math.sign(n.z)*s,n.vz*=-.15),n.y>F.goalHeight-we.radius&&(a(n.x,n.y,n.z,Math.abs(n.vy)),n.y=F.goalHeight-we.radius,n.vy*=-.1)}function Uo(n,e){if(n.kickLock>0&&(n.kickLock-=e),n.netHit&&(n.netHit.age+=e),n.owner)return;if(n.y>we.radius+.01||n.vy>0){n.vy-=we.gravity*e;let i=1-we.airDrag*e;n.vx*=i,n.vz*=i;let r=Math.hypot(n.vx,n.vz);if(r>1&&n.spin!==0){let s=-n.vz/r,a=n.vx/r;n.vx+=s*n.spin*we.spinCurve*e*r*.12,n.vz+=a*n.spin*we.spinCurve*e*r*.12}}if(n.x+=n.vx*e,n.y+=n.vy*e,n.z+=n.vz*e,n.y<we.radius&&(n.y=we.radius,n.vy<-2.2?(n.vy=-n.vy*we.bounce,n.vx*=.88,n.vz*=.88,n.spin*=.5):n.vy=0),n.y<=we.radius+.001&&n.vy===0){let i=Math.hypot(n.vx,n.vz);if(i>0){let r=Math.max(0,i-(we.rollFriction+i*.22)*e);n.vx*=r/i,n.vz*=r/i}n.spin*=1-2.5*e}Lf(n)?n.hitWoodwork=.6:n.hitWoodwork>0&&(n.hitWoodwork-=e),Uf(n),Do(n,e)}function Do(n,e){let t=Math.hypot(n.vx,n.vz);t>.05&&(n.rollAxisX=-n.vz/t,n.rollAxisZ=n.vx/t,n.roll+=t*e/we.radius)}function Us(n,e,t=1/30){let i={...n,owner:null,netHit:null},r=[];for(let s=0;s<e;s+=t)Uo(i,t),r.push({t:s+t,x:i.x,y:i.y,z:i.z});return r}function yi(n,e){let t=n.ball;if(t.owner===e)return;let i=t.lastTouch;t.owner=e,t.intended=null,t.spin=0,t.inNet=!1,e.stats.touches+=1,i&&i!==e&&n.pendingPass&&n.pendingPass.from===i&&(i.team===e.team&&(i.stats.passesDone+=1,n.pendingAssist=i),n.pendingPass=null),i&&i.team!==e.team&&(n.pendingAssist=null),n.pendingPass&&n.pendingPass.from.team!==e.team&&(n.pendingPass=null),t.lastTouch=e,n.emit("touch",{player:e})}function su(n){let e=n.ball;if(e.owner||e.inNet||n.phase!=="play")return;let t=Math.hypot(e.vx,e.vz),i=null,r=1/0;for(let a of n.players){if(a.state==="stumble"||a.blind>0||e.kickLock>0&&e.lockedKicker===a)continue;let o=Math.hypot(e.x-a.x,e.z-a.z),l=a.isKeeper&&Vi(n.teams[a.team].dir,a.x,a.z),c=l&&a.state==="dive",h=we.controlRange+(c?1:l?.3:0)+(a.state==="slide"?.45:0),d=l?2.6:we.controlHeight+(e.intended===a?.35:0);o>h||e.y>d||!a.isKeeper&&t>21&&e.intended!==a&&e.y>.5||o<r&&(r=o,i=a)}if(!i)return;if(i.state==="slide"){Wi(n,i,Math.cos(i.facing),Math.sin(i.facing),7.5),i.stats.tackles+=1,n.emit("tackle",{player:i,slide:!0});return}let s=e.lastTouch&&e.lastTouch.team!==i.team;if(i.isKeeper&&s&&t>12){let a=n.teams[i.team];if(i.stats.saves+=1,a.stats.saves+=1,n.lastShot&&n.lastShot.team!==i.team&&(n.lastShot.saved=!0),t>19&&n.rng.chance(.55)){let o=Math.sign(e.z)||(n.rng.chance(.5)?1:-1);n.rng.chance(.55)?Wi(n,i,-a.dir*.45,o,t*.42):Wi(n,i,a.dir*.7,o*.8,t*.36),e.vy=3.5,e.kickLock=.35,e.lockedKicker=i,n.emit("save",{player:i,parried:!0});return}yi(n,i),n.emit("save",{player:i,parried:!1});return}yi(n,i)}function au(n,e){let t=n.ball,i=t.owner;if(!i)return;let r=Math.hypot(i.vx,i.vz),s=.55+Math.min(r,9)*.045,a=i.x+Math.cos(i.facing)*s,o=i.z+Math.sin(i.facing)*s,l=Math.min(1,e*16),c=t.x+(a-t.x)*l,h=t.z+(o-t.z)*l;t.vx=(c-t.x)/e,t.vz=(h-t.z)/e,t.x=c,t.z=h,t.y=we.radius,t.vy=0,Do(t,e)}function Qn(n,e,t,i,r,s=0){let a=n.ball;a.owner=null,a.vx=t,a.vy=i,a.vz=r,a.spin=s,a.kickLock=en.receiveLock,a.lockedKicker=e,a.lastTouch=e,a.y=Math.max(a.y,we.radius+.01),e.kickAnim=1,e.kickFoot=-e.kickFoot,e.facing=Math.atan2(r,t)}function Wi(n,e,t,i,r){let s=n.ball,a=s.owner;s.owner=null;let o=Math.hypot(t,i)||1;s.vx=t/o*r,s.vz=i/o*r,s.vy=1.2,s.kickLock=.18,s.lockedKicker=a||null,s.lastTouch=e,s.intended=null,a&&a!==e&&(a.state="stumble",a.stateTime=0)}function ou(n,e=7){let t=we.rollFriction,i=.22,r=l=>l/i-t/(i*i)*Math.log(t+i*l),s=n+r(e),a=e,o=40;for(let l=0;l<30;l++){let c=(a+o)/2;r(c)<s?a=c:o=c}return a}function Un(n,e,t,i=1){let r=n.ball,s=t.x,a=t.z,o=Math.hypot(s-r.x,a-r.z),l=o/((ou(o)+7)/2);s+=t.vx*l*.85,a+=t.vz*l*.85;let c=Math.hypot(s-r.x,a-r.z),h=Ue(ou(c,6.5+c*.08)*i,en.passMin,en.passMax);Qn(n,e,(s-r.x)/c*h,0,(a-r.z)/c*h,0),r.y=we.radius,r.intended=t,n.pendingPass={from:e,to:t},e.stats.passes+=1,n.emit("pass",{player:e,to:t,lofted:!1})}function qt(n,e,t,i,r=null){let s=n.ball,a=Math.max(4,Math.hypot(t-s.x,i-s.z)),o=Ue(en.loftPassSpeed+a*.16,12,26),l=a/o,c=we.gravity*l/2,h=1+we.airDrag*l*.55;Qn(n,e,(t-s.x)/a*o*h,c,(i-s.z)/a*o*h,0),s.intended=r,r&&(n.pendingPass={from:e,to:r}),e.stats.passes+=1,n.emit("pass",{player:e,to:r,lofted:!0})}var Ds=n=>1-n.stamina/mt.staminaMax,lu=n=>n.stamina/mt.staminaMax;function cu(n){return n.stamina<mt.tiredBelow?.78+.22*(n.stamina/mt.tiredBelow):1}var hu=n=>n.stamina>4,Xi=(n,e)=>n.stamina>e;function uu(n,e,t){n.sprinting?n.stamina=Math.max(0,n.stamina-mt.sprintDrain*e):n.stamina=Math.min(mt.staminaMax,n.stamina+mt.recoverRate*e*(t<2?1.6:1))}function du(n,e){n.stamina=Math.max(0,n.stamina-e)}function pu(n){n.stamina=Math.min(mt.staminaMax,n.stamina+12)}function Or(n,e,t,i,r,s=0,a=!1,o=a?"finesse":"shot"){let l=n.ball,c=n.rng,h=n.teams[e.team],d=un(h.dir),u=Ds(e),m=.42+Math.hypot(un(h.dir)-l.x,l.z)*.035+s*.9+u*.7+Math.max(0,r-.85)*3.2;a&&(m*=.5);let g=t+c.wobble()*m,f=Ue(i+c.wobble()*m*.45+r*.25,.25,3.4),v=d-l.x,y=(en.shotMin+(en.shotMax-en.shotMin)*r)*(a?.8:1),x=Math.hypot(v,g-l.z),_=x/(y*(1-we.airDrag*.25*x/y)),M=-Math.sign(g||1)*Math.sign(v),T=a?1.5:(.1+r*.2)*(.5+c.next())*(x>14?1:.3),C=M*T,I=.5*T*we.spinCurve*y*.12*_*_*.85,B=g+Math.sign(g||1)*I-l.z,O=Math.hypot(v,B),z=(f-Math.max(we.radius,l.y))/_+we.gravity*_/2;Qn(n,e,v/O*y,Math.min(z,9.5),B/O*y,C),l.intended=null,e.stats.shots+=1,n.teams[e.team].stats.shots+=1;let X=Math.abs(g)<F.goalWidth/2-.1&&f<F.goalHeight-.05;n.lastShot={player:e,team:e.team,onFrame:X,time:n.matchTime,at:n.time,power:r,saved:!1,kind:o},X&&(n.teams[e.team].stats.onTarget+=1),n.emit("shot",{player:e,power:r,kind:o})}var Df={bicycle:.74,volley:.86,header:.5};function Nf(n,e){let t=n.ball,i=n.teams[e.team],r=un(i.dir),s=Math.atan2(-t.z,r-e.x),a=Math.cos(e.facing-s);return t.y>1.35&&a<-.1?"bicycle":t.y>1.25?"header":"volley"}function Of(n,e,t){let i=n.ball,a=(n.teams[1-e.team].players[0].z>0?-1:1)*(F.goalWidth/2-.65)*n.rng.range(.45,1),o=t==="header"?n.rng.range(.3,.9):n.rng.range(.5,1.9);i.owner=null,Or(n,e,a,o,Df[t],t==="bicycle"?.45:.3,!1,t),e.kickAnim=0,e.state=t,e.stateTime=0,e.vx*=.35,e.vz*=.35,t==="bicycle"&&(e.facing+=Math.PI),n.emit("acrobatic",{player:e,kind:t})}function zf(n,e){let t=n.teams[e.team],i=n.ball,r=Math.sign(i.z)||(n.rng.chance(.5)?1:-1);Qn(n,e,t.dir*n.rng.range(9,14),5.5,r*n.rng.range(3,8),0),e.kickAnim=0,e.state="header",e.stateTime=0,e.facing=Math.atan2(n.ball.vz,n.ball.vx),n.emit("clearance",{player:e})}function fu(n){let e=n.ball;if(!(e.owner||e.inNet||n.phase!=="play")&&!(e.y<.85||e.y>2.45||e.vy>3))for(let t of n.players){if(t.isKeeper||t.state!=="run"||e.kickLock>0&&e.lockedKicker===t||Math.hypot(e.x-t.x,e.z-t.z)>1.35)continue;let r=n.teams[t.team],s=Math.hypot(un(r.dir)-t.x,t.z),a=t===n.controlled&&!n.autopilot&&r.isHuman;if(s<21){if(a?!n.humanWantsShot:!n.rng.chance(e.intended===t?.55:.3))continue;Of(n,t,Nf(n,t));return}if(Math.hypot(-un(r.dir)-t.x,t.z)<26&&!a&&n.rng.chance(.4)){zf(n,t);return}}}function Ns(n,e){let t=n.ball;if(e.tackleCooldown>0)return!1;e.tackleCooldown=mt.tackleCooldown,e.state="lunge",e.stateTime=0;let i=t.owner,r=t.x-e.x,s=t.z-e.z,a=Math.hypot(r,s);if(e.facing=Math.atan2(s,r),e.vx+=r/(a||1)*4,e.vz+=s/(a||1)*4,!i||i.team===e.team||a>mt.tackleRange)return!1;if(i.state==="roulette")return n.emit("tackle",{player:e,won:!1}),!1;let o=Math.hypot(i.vx,i.vz),l=Math.cos(i.facing-Math.atan2(e.z-i.z,e.x-i.x))<-.4,c=.78-a*.18-o*.025+Ds(i)*.2+lu(e)*.08;l&&(c-=.25);let h=n.rng.chance(Ue(c,.12,.9));return n.emit("tackle",{player:e,won:h}),h?(e.stats.tackles+=1,n.teams[e.team].stats.tackles+=1,n.rng.chance(.55)?(t.owner=null,i.state="stumble",i.stateTime=0,yi(n,e)):Wi(n,e,r+n.rng.wobble()*.6,s+n.rng.wobble()*.6,5.5),!0):!1}function Os(n,e,t,i){if(e.tackleCooldown>0||e.state!=="run")return!1;let r=Math.hypot(t,i)||1;e.state="slide",e.stateTime=0,e.slideResolved=!1,e.tackleCooldown=mt.tackleCooldown*1.6;let s=10.5;return e.vx=t/r*s,e.vz=i/r*s,e.facing=Math.atan2(i,t),du(e,8),n.emit("slide",{player:e}),!0}function mu(n){let e=n.ball,t=e.owner;if(!(!t||t.state==="roulette"))for(let i of n.players)i.state!=="slide"||i.team===t.team||i.stateTime>.6||i.slideResolved||Math.hypot(e.x-i.x,e.z-i.z)>1.15||(i.slideResolved=!0,n.rng.chance(.82)&&(Wi(n,i,Math.cos(i.facing),Math.sin(i.facing),7),i.stats.tackles+=1,n.teams[i.team].stats.tackles+=1,n.emit("tackle",{player:i,won:!0,slide:!0})))}function gu(n,e,t,i,r){return{id:n*10+e,team:n,slot:e,role:t.role,isKeeper:t.role==="GK",name:i,number:r,x:0,z:0,vx:0,vz:0,facing:0,stamina:mt.staminaMax,pace:1,sprinting:!1,wantX:0,wantZ:0,wantSprint:!1,moveMode:"target",inputX:0,inputZ:0,state:"run",stateTime:0,dive:null,kickAnim:0,kickFoot:1,tackleCooldown:0,stumble:0,stride:0,pressTimer:0,runTimer:0,runX:0,runZ:0,decisionTimer:0,holdTimer:0,celebrate:0,stats:{goals:0,shots:0,passes:0,passesDone:0,tackles:0,saves:0,touches:0}}}var Ff=n=>Math.hypot(n.vx,n.vz),Bf={bicycle:1.15,volley:.5,header:.8};function kf(n,e){let t=cu(n);return(n.sprinting?mt.sprintSpeed:mt.jogSpeed)*t*(e?mt.dribbleSlow:1)*(n.isKeeper?.92:1)*n.pace}function ct(n,e,t,i=!1){n.moveMode="target",n.wantX=e,n.wantZ=t,n.wantSprint=i}function vu(n,e,t,i){n.moveMode="input",n.inputX=e,n.inputZ=t,n.wantSprint=i}function yu(n,e,t){n.stateTime+=e,n.tackleCooldown>0&&(n.tackleCooldown-=e),n.kickAnim>0&&(n.kickAnim=Math.max(0,n.kickAnim-e*3.2)),n.celebrate>0&&(n.celebrate-=e),n.skillCooldown>0&&(n.skillCooldown-=e);let i=Bf[n.state];if(i){n.vx*=1-3*e,n.vz*=1-3*e,n.x+=n.vx*e,n.z+=n.vz*e,n.stateTime>i&&(n.state="run",n.stateTime=0),zs(n);return}if((n.state==="roulette"&&n.stateTime>.5||n.state==="flick"&&n.stateTime>.3)&&(n.state="run",n.stateTime=0),n.state==="slide"||n.state==="lunge"){let p=n.state==="slide"?2.6:5;n.vx*=1-p*e,n.vz*=1-p*e,n.x+=n.vx*e,n.z+=n.vz*e,n.stateTime>(n.state==="slide"?.75:.32)&&(n.state="run",n.stateTime=0),zs(n);return}if(n.state==="stumble"){n.vx*=1-6*e,n.vz*=1-6*e,n.x+=n.vx*e,n.z+=n.vz*e,n.stateTime>.55&&(n.state="run",n.stateTime=0),zs(n);return}if(n.state==="dive"){let p=n.dive,m=Ue(n.stateTime/p.duration,0,1);n.x=p.fromX+(p.toX-p.fromX)*Math.sin(m*Math.PI/2),n.z=p.fromZ+(p.toZ-p.fromZ)*Math.sin(m*Math.PI/2),n.vx=0,n.vz=0,n.stateTime>p.duration+.55&&(n.state="run",n.stateTime=0,n.dive=null);return}let r,s,a=kf(n,t);if(n.moveMode==="input"){let p=Math.hypot(n.inputX,n.inputZ),m=p>1?1/p:1;r=n.inputX*m*a,s=n.inputZ*m*a}else{let p=n.wantX-n.x,m=n.wantZ-n.z,g=Math.hypot(p,m),f=g<.35?0:Math.min(a,g*2.2);r=g>0?p/g*f:0,s=g>0?m/g*f:0}let o=Math.hypot(r,s)>.3;n.sprinting=n.wantSprint&&o&&hu(n);let l=r-n.vx,c=s-n.vz,h=Math.hypot(l,c),d=mt.accel*e*(t?.85:1);h>d?(n.vx+=l/h*d,n.vz+=c/h*d):(n.vx=r,n.vz=s),n.x+=n.vx*e,n.z+=n.vz*e;let u=Ff(n);if(u>.4){let p=Math.atan2(n.vz,n.vx);n.facing+=Co(n.facing,p)*Math.min(1,mt.turnRate*e)}n.stride+=2*u*e/(1.4+u*.28),uu(n,e,u),zs(n)}function No(n,e,t,i,r=8){let s=Math.atan2(t-n.z,e-n.x);n.facing+=Co(n.facing,s)*Math.min(1,r*i)}function zs(n){let e=F.halfLength+2.5,t=F.halfWidth+2.5;n.x=Ue(n.x,-e,e),n.z=Ue(n.z,-t,t)}function xu(n){for(let t=0;t<n.length;t++)for(let i=t+1;i<n.length;i++){let r=n[t],s=n[i];if(r.state==="dive"||s.state==="dive")continue;let a=s.x-r.x,o=s.z-r.z,l=Math.hypot(a,o);if(l>0&&l<.9){let c=(.9-l)/2;r.x-=a/l*c,r.z-=o/l*c,s.x+=a/l*c,s.z+=o/l*c}}}function _u(n,e,t){let i=n.ball,r=i.owner,s=new Set;if(r&&r.team!==e.index&&n.phase==="play"){let a=vi[e.tactic].pressers+(e.pressCall>0?1:0),o=e.players.filter(l=>!l.isKeeper).sort((l,c)=>Math.hypot(l.x-i.x,l.z-i.z)-Math.hypot(c.x-i.x,c.z-i.z));for(let l of o){if(s.size>=a)break;if(l===t){s.add(l);continue}s.add(l)}}return e.pressers=s,s}function Mu(n,e,t,i,r){t.aiRole="press";let a=Ht(e.dir)-i.x,o=-i.z,l=Math.hypot(a,o)||1,c=Math.hypot(i.x-t.x,i.z-t.z),h=c>3?1.1:.5;ct(t,i.x+a/l*h+i.vx*.2,i.z+o/l*h+i.vz*.2,c>4&&Xi(t,25)),Hf(n,e,t,i,r,c)}function Hf(n,e,t,i,r,s){if(s>1.5||t.tackleCooldown>0)return;let a=e.isHuman&&!n.autopilot?1.1:n.difficulty.tackleRate*e.style.press;n.rng.chance(a*r)&&(s>1.2&&n.rng.chance(.18)?Os(n,t,i.x-t.x,i.z-t.z):Ns(n,t))}var Ft=(n,e)=>(e-Ht(n.dir))*n.dir,zr=(n,e)=>Ht(n.dir)+n.dir*e;function Gf(n,e,t,i){let r=n.ball,s=e.formation.slots[t.slot],a=vi[e.tactic],o=Ft(e,r.x),l=(o-34)*.55+a.shift+(i?5:-3),c=s.x+l,h=s.role;jh(h)?c=Ue(c,7,Math.min(46,o+4)):h==="ST"?c=Ue(c,30,63):c=Ue(c,12,60);let d=i?1.08:.82,u=s.z*a.width*d+r.z*(i?.22:.42);return u=Ue(u,-F.halfWidth+1.5,F.halfWidth-1.5),{x:zr(e,c),z:u}}function Fr(n,e){n.ballPathTick!==n.tick&&(n.ballPath=Us(n.ball,2.2,1/20),n.ballPathTick=n.tick);let t=n.ballPath,i=mt.sprintSpeed*.92;for(let s of t){if(s.y>1.6)continue;if(Math.hypot(s.x-e.x,s.z-e.z)/i+.12<=s.t)return{x:s.x,z:s.z,t:s.t}}let r=t[t.length-1];return{x:r.x,z:r.z,t:2.2}}function Vf(n,e){let t=null,i=1/0;for(let r of e.players){if(r.isKeeper||r.state==="stumble")continue;let s=Fr(n,r),a=s.t+Math.hypot(s.x-r.x,s.z-r.z)*.01;a<i&&(i=a,t=r,r.chasePoint=s)}return t}function Wf(n,e,t,i){let r=n.rng,s=t.role==="ST"?9:t.role==="LM"||t.role==="RM"?7:t.role==="CM"?5:2,a=r.range(1,s+4),o=i.x+e.dir*a,l=i.z+r.wobble()*4;Ft(e,n.ball.x)>46&&(t.role==="LM"||t.role==="RM"||t.role==="CM")&&r.chance(.55)&&(o=zr(e,r.range(54,62)),l=(t.role==="LM"?-1:t.role==="RM"?1:r.chance(.5)?-1:1)*r.range(1.5,8));let h=null,d=1/0;for(let p of n.teams[1-e.index].players){let m=Math.hypot(p.x-o,p.z-l);m<d&&(d=m,h=p)}h&&d<5&&(o+=(o-h.x)/d*(5-d)*.8,l+=(l-h.z)/d*(5-d)*.8);let u=Ue(Ft(e,o),8,64);t.runX=zr(e,u),t.runZ=Ue(l,-F.halfWidth+1.2,F.halfWidth-1.2),t.runTimer=r.range(1.4,3.2)}function bu(n,e,t,i){let r=n.ball,s=r.owner,a=r.intended&&r.intended.team===e.index?r.intended:null,o=s&&s.team===e.index||!!a,l=n.teams[1-e.index];e.pressCall>0&&(e.pressCall-=t);let c=null;!s&&!a&&(c=Vf(n,e));let h=_u(n,e,i),d=new Set;for(let u of e.players){if(u.aiRole="shape",u.isKeeper||u===i||u===s||u.state!=="run")continue;let p=Gf(n,e,u,o);if(u===a){let f=Fr(n,u);u.aiRole="receive",ct(u,f.x,f.z,Math.hypot(f.x-u.x,f.z-u.z)>3);continue}if(u===c){u.aiRole="chase";let f=u.chasePoint||Fr(n,u);ct(u,f.x,f.z,!0);continue}if(h.has(u)){Mu(n,e,u,s,t);continue}if(o){u.aiRole="support",u.runTimer-=t,u.runTimer<=0&&Wf(n,e,u,p);let f=u.runX*.75+p.x*.25,v=u.runZ*.75+p.z*.25,y=Math.hypot(f-u.x,v-u.z)>9;ct(u,f,v,y&&Xi(u,45));continue}u.aiRole="mark";let m=null,g=10;for(let f of l.players){if(f.isKeeper||d.has(f)||f===s)continue;let v=Math.hypot(f.x-p.x,f.z-p.z);v<g&&(g=v,m=f)}if(m){d.add(m);let f=Ht(e.dir),v=Math.hypot(f-m.x,-m.z)||1,y=m.x+(f-m.x)/v*1.8,x=m.z+-m.z/v*1.8;ct(u,y*.7+p.x*.3,x*.7+p.z*.3,Math.hypot(y-u.x,x-u.z)>7)}else ct(u,p.x,p.z,!1)}}function ji(n,e,t,i,r){let s=99,a=99;for(let o of r){let l=iu(o.x,o.z,e,t,i.x,i.z);l.t>.05&&(s=Math.min(s,l.distance+l.t*.6)),a=Math.min(a,Math.hypot(o.x-i.x,o.z-i.z))}return{lane:s,space:a}}function xi(n){return(n.half-1)*Tt.halfMinutes+n.halfClock/Tt.realSecondsPerHalf*Tt.halfMinutes}function Bs(n){let e=xi(n),t=n.half*Tt.halfMinutes;if(e>=t)return`${t}+${Math.min(9,Math.floor(e-t)+1)}`;let i=Math.floor(e),r=Math.floor((e-i)*60);return`${String(i).padStart(2,"0")}:${String(r).padStart(2,"0")}`}function Br(n,e){n.phase=e,n.phaseTime=0}function Fs(n,e){Lo(n.ball,0,0),n.ball.lastTouch=null;for(let s of n.teams)for(let a of s.players){let o=s.formation.slots[a.slot],l=Math.min(o.x*.62,30.5);a.x=zr(s,l),a.z=o.z*.9,a.vx=0,a.vz=0,a.state="run",a.stateTime=0,a.dive=null,a.facing=s.dir>0?0:Math.PI,pu(a)}let t=n.teams[e],i=t.players[6];i.x=-t.dir*.45,i.z=0;let r=t.players[4];r.x=-t.dir*1,r.z=-3.5,n.setPiece={kind:"kickoff",team:e,taker:i,x:0,z:0},Br(n,"kickoff"),yi(n,i),n.emit("kickoff",{team:e})}function Oo(n,e,t,i,r){let s=n.teams[t];Lo(n.ball,i,r);let a;if(e==="goalkick")a=s.players[0];else{a=null;let c=1/0;for(let h of s.players){if(h.isKeeper)continue;let d=Math.hypot(h.x-i,h.z-r);d<c&&(c=d,a=h)}}let o=e==="corner"?Math.sign(i)*.6:0,l=e==="throw"?Math.sign(r)*.5:e==="corner"?Math.sign(r)*.6:0;a.x=i+o,a.z=r+l,a.vx=0,a.vz=0,a.state="run",a.facing=Math.atan2(-r,-i*.3+s.dir*10),n.setPiece={kind:e,team:t,taker:a,x:i,z:r},s.stats[e==="corner"?"corners":e==="throw"?"throws":"goalKicks"]+=1,Br(n,"setpiece"),yi(n,a),n.ball.x=i,n.ball.z=r,n.emit("setpiece",{kind:e,team:t})}function Eu(n,e){n.phaseTime+=e;let t=n.ball;if((n.phase==="play"||n.phase==="setpiece"||n.phase==="kickoff")&&(n.halfClock+=e),t.owner&&n.phase==="play"&&(n.teams[t.owner.team].stats.possession+=e),n.phase==="goal"&&n.phaseTime>Tt.goalCelebration){Su(n)?Tu(n):Fs(n,n.concededLast);return}if(n.phase==="halftime"&&n.phaseTime>4.2){n.half=2,n.halfClock=0;for(let r of n.teams)r.dir=-r.dir;Fs(n,1-n.firstKickoff);return}if(n.phase==="play"){if(Math.abs(t.z)>F.halfWidth+we.radius){let r=t.lastTouch?t.lastTouch.team:0;Oo(n,"throw",1-r,Ue(t.x,-F.halfLength+1,F.halfLength-1),Math.sign(t.z)*F.halfWidth);return}if(Math.abs(t.x)>F.halfLength+we.radius){let r=Math.sign(t.x),s=n.teams.find(c=>Math.sign(Ht(c.dir))===r),a=n.teams[1-s.index];if(Math.abs(t.z)<F.goalWidth/2&&t.y<F.goalHeight){jf(n,a,s);return}(t.lastTouch?t.lastTouch.team:a.index)===s.index?Oo(n,"corner",a.index,r*(F.halfLength-.3),Math.sign(t.z||1)*(F.halfWidth-.3)):Oo(n,"goalkick",s.index,r*(F.halfLength-5.5),Math.sign(t.z||1)*3);return}Su(n)&&!Xf(n)&&Tu(n)}}function Su(n){return n.halfClock>=Tt.realSecondsPerHalf}function Xf(n){if(n.halfClock-Tt.realSecondsPerHalf>Tt.realSecondsPerHalf*.06)return!1;let t=n.ball,i=t.owner||t.lastTouch;return i?Ft(n.teams[i.team],t.x)>46:!1}function Tu(n){if(n.half===1)Br(n,"halftime"),n.emit("halftime",{});else{Br(n,"fulltime"),n.ball.owner=null;let[e,t]=n.teams,i=e.score===t.score?null:e.score>t.score?e:t;if(i)for(let r of i.players)r.celebrate=600;n.emit("fulltime",{winner:i?i.index:-1})}}function jf(n,e,t){let r=n.ball.lastTouch,s=r&&r.team===t.index;e.score+=1;let a=Math.min(n.half*45+5,Math.floor(xi(n))+1),o={team:e.index,name:r?r.name:"Unknown",minute:a,ownGoal:s};n.goals.push(o),r&&!s&&(r.stats.goals+=1,r.celebrate=Tt.goalCelebration);let l=n.pendingAssist&&n.pendingAssist.team===e.index&&n.pendingAssist!==r?n.pendingAssist:null;o.assist=l?l.name:null;let c=n.lastShot;o.kind=c&&!s&&c.player===r&&n.time-c.at<3?c.kind:null,n.concededLast=t.index,Br(n,"goal"),n.emit("goal",{team:e.index,scorer:r,ownGoal:s,record:o})}function ks(n,e){if(e.skillCooldown>0||n.ball.owner!==e)return!1;let t=null,i=3;for(let l of n.teams[1-e.team].players){let c=Math.hypot(l.x-e.x,l.z-e.z);c<i&&(i=c,t=l)}let r=Math.cos(e.facing),a=-Math.sin(e.facing),o=r;return t&&(t.x-e.x)*a+(t.z-e.z)*o>0&&(a=-a,o=-o),e.vx+=a*3.2,e.vz+=o*3.2,e.state="roulette",e.stateTime=0,e.skillCooldown=2.6,n.emit("skill",{player:e,kind:"roulette"}),!0}function Hs(n,e){if(e.skillCooldown>0||n.ball.owner!==e)return!1;let t=Math.hypot(e.vx,e.vz),i=Math.cos(e.facing),r=Math.sin(e.facing);return Qn(n,e,i*(t+3.6),6.4,r*(t+3.6),0),n.ball.intended=e,n.ball.kickLock=.35,e.kickAnim=0,e.state="flick",e.stateTime=0,e.skillCooldown=2.2,n.emit("skill",{player:e,kind:"rainbow"}),!0}function zo(n,e){let t=null,i=1/0;for(let r of n.teams[1-e.team].players){let s=Math.hypot(r.x-e.x,r.z-e.z);s<i&&(i=s,t=r)}return{player:t,distance:i}}function qf(n,e){let t=n.teams[e.team],i=un(t.dir),r=Math.hypot(i-e.x,e.z);if(r>27)return{value:-1,d:r};let s=Math.abs(Math.atan2(Math.abs(e.z),Math.abs(i-e.x))),a=0;for(let l of n.teams[1-e.team].players){let c=(l.x-e.x)*t.dir;if(c<.5||c>r)continue;let h=e.z+(0-e.z)*(c/Math.abs(i-e.x));Math.abs(l.z-h)<1.3&&!l.isKeeper&&(a+=1)}return{value:1.62-r/18-s*.45-a*.2+(r<12?.3:0)+(r<17?.15:0)+(e.role==="ST"?0:.14),d:r}}function Yf(n,e){let t=n.teams[e.team],i=n.teams[1-e.team].players[0],r=F.goalWidth/2-.55,a=(i.z>e.z*.3?-1:1)*r*n.rng.range(.55,.95),o=n.rng.chance(.55)?n.rng.range(.3,.8):n.rng.range(1.4,2.1);return{z:a,y:o,power:n.rng.range(.62,.92),team:t}}function wu(n,e,t){let i=n.teams[e.team],r=n.teams[1-e.team].players,s=n.rng,a=zo(n,e);if(e.decisionTimer-=t,a.player&&!(e.skillCooldown>0)){let u=Math.cos(Math.atan2(a.player.z-e.z,a.player.x-e.x)-e.facing);if(u>.3&&a.distance<1.6&&s.chance(t*.45)&&ks(n,e)||u>.6&&a.distance>1.7&&a.distance<3.2&&s.chance(t*.5)&&Hs(n,e))return}if(e.decisionTimer<=0){e.decisionTimer=s.range(.22,.48);let u=Ft(i,e.x),p=qf(n,e),m={kind:"dribble",value:.42+Math.min(a.distance,8)/8*.35-(u>60?.25:u>50?.12:0)};if(p.value>0){let f=p.value+(a.distance<2?.1:0)+n.difficulty.shootBias+i.style.shoot+s.next()*.22;f>m.value&&(m={kind:"shoot",value:f})}for(let f of i.players){if(f===e)continue;let v=Math.hypot(f.x-e.x,f.z-e.z);if(v<4||v>36||f.isKeeper&&a.distance>2.5)continue;let{lane:y,space:x}=ji(n,e.x,e.z,f,r),_=(Ft(i,f.x)-u)/26,M=.28+Ue(_,-.6,.9)*.75+Math.min(x,7)/7*.42+Math.min(y,3.5)/3.5*.5-(v>28?.3:0);y<1.1&&(M-=.65),a.distance<2.2&&(M+=.15),f.isKeeper&&(M-=.35),u>48&&(M-=.22),Ft(i,f.x)>51&&Math.abs(f.z)<11&&f.role!=="ST"&&(M+=.36),f.role==="ST"&&x<2.5&&(M-=.22),M+=s.next()*.12,M>m.value&&(m={kind:"pass",value:M,mate:f,lane:y})}if(Math.abs(e.z)>10&&u>54){let f=i.players.filter(v=>v!==e&&Ft(i,v.x)>50&&Math.abs(v.z)<9);if(f.length>0){let v=s.pick(f),y=.95+s.next()*.2;y>m.value&&(m={kind:"cross",value:y,mate:v})}}if(m.kind==="shoot"){let f=Yf(n,e);Or(n,e,f.z,f.y,f.power,a.distance<2?.6:.15);return}if(m.kind==="pass"){let f=m.mate;f.vx*i.dir>3&&Ft(i,f.x)>u+6&&m.lane<2&&Math.hypot(f.x-e.x,f.z-e.z)>14?qt(n,e,f.x+f.vx*.9,f.z+f.vz*.9,f):Un(n,e,f);return}if(m.kind==="cross"){let f=m.mate;qt(n,e,f.x+f.vx*.7,f.z+f.vz*.7,f);return}}let l=un(i.dir)-e.x,c=-e.z*.6,h=Math.hypot(l,c)||1;if(l/=h,c/=h,a.player&&a.distance<5){let u=e.x-a.player.x,p=e.z-a.player.z,m=Math.hypot(u,p)||1,g=(5-a.distance)/5;l+=u/m*g*.9,c+=p/m*g*1.2}let d=a.distance>2.5&&Xi(e,35)&&Ft(i,e.x)<58;ct(e,e.x+l*6,Ue(e.z+c*6,-F.halfWidth+2,F.halfWidth-2),d)}function Fo(n,e,t,i){let r=null,s=1/0;for(let a of n.players){if(a.isKeeper||a===i)continue;let o=Math.hypot(a.x-e,a.z-t);o<s&&(s=o,r=a)}return r}function kr(n,e,t,i){let r=n.teams[e.team],s=t-e.x,a=i-e.z,o=Math.hypot(s,a);o<.5?(s=Math.cos(e.facing),a=Math.sin(e.facing)):(s/=o,a/=o);let l=null,c=-1/0;for(let h of r.players){if(h===e)continue;let d=h.x-e.x,u=h.z-e.z,p=Math.hypot(d,u);if(p<2)continue;let m=(d*s+u*a)/p;if(m<.35)continue;let g=m*2.2-p/40-(h.isKeeper?.6:0);g>c&&(c=g,l=h)}return l}function $f(n,e){let t=n.ball,i=Fo(e,t.x+t.vx*.4,t.z+t.vz*.4,n.controlled);i&&(n.controlled=i,n.switchCooldown=.6,n.emit("switch",{player:i}))}function Au(n,e,t){let i=n.teams[n.humanTeam],r=n.ball;if(!e)return;if(n.switchCooldown>0&&(n.switchCooldown-=t),e.tactic!==null&&e.tactic!==void 0&&e.tactic!==i.tactic&&(i.tactic=e.tactic,n.emit("tactic",{team:i.index,tactic:e.tactic})),(!n.controlled||n.controlled.team!==i.index||n.controlled.isKeeper)&&(n.controlled=Fo(i,r.x,r.z,null)),r.owner&&r.owner.team===i.index&&!r.owner.isKeeper)n.controlled=r.owner;else if(r.intended&&r.intended.team===i.index&&!r.intended.isKeeper)n.controlled=r.intended;else if(e.switch)$f(n,i);else if(!r.owner||r.owner.team!==i.index){let d=n.controlled,u=Fo(i,r.x,r.z,null),p=Math.hypot(d.x-r.x,d.z-r.z),m=u?Math.hypot(u.x-r.x,u.z-r.z):1/0;u&&u!==d&&p>11&&m<p-7&&!(n.switchCooldown>0)&&e.idle>.4&&(n.controlled=u,n.switchCooldown=1.2)}let s=n.controlled,a=n.phase!=="play"&&n.setPiece&&n.setPiece.taker===s,o=Math.hypot(e.moveX,e.moveZ)>.1;if(!a&&!o&&r.intended===s){let d=Fr(n,s);ct(s,d.x,d.z,Math.hypot(d.x-s.x,d.z-s.z)>3)}else a||vu(s,e.moveX,e.moveZ,e.sprint);n.humanWantsShot=!!(e.shootDown||e.shootUp||e.tackle);let l=e.aim?e.aim.x:s.x+Math.cos(s.facing)*10,c=e.aim?e.aim.z:s.z+Math.sin(s.facing)*10;if(r.owner===s){if(e.skill&&ks(n,s)||e.flick&&Hs(n,s))return;if(e.shootDown&&(n.charge=Math.min(1,(n.charge||0)+t/en.chargeTime)),e.shootUp&&n.charge>0){let d=Math.max(.15,n.charge);n.charge=0;let u=un(i.dir);if(Math.hypot(u-s.x,s.z)<38||(l-s.x)*i.dir>0&&Math.abs(l-u)<10){let m;if(Math.abs(l-u)<12)m=c;else{let v=(u-s.x)/(l-s.x||.001);m=v>0?s.z+(c-s.z)*v:0}m=Ue(m,-F.goalWidth/2+.35,F.goalWidth/2-.35);let g=zo(n,s).distance<2?.5:.1,f=!!e.sprint;Or(n,s,m,(f?.6:.35)+d*(f?1:1.55),d,g,f)}else qt(n,s,l,c,kr(n,s,l,c));return}if(e.pass){let d=kr(n,s,l,c);d?Un(n,s,d):qt(n,s,l,c,null),n.charge=0;return}if(e.loft){let d=kr(n,s,l,c);if(d&&!d.isKeeper){let p=d.x+i.dir*4.5+d.vx*.5,m=d.z+d.vz*.5;qt(n,s,Ue(p,-F.halfLength+2,F.halfLength-2),Ue(m,-F.halfWidth+1,F.halfWidth-1),d)}else qt(n,s,l,c,null);n.charge=0;return}}else{if(n.charge=0,n.phase!=="play")return;if(e.tackle&&Ns(n,s),e.slide){let d=e.moveX||Math.cos(s.facing),u=e.moveZ||Math.sin(s.facing);Os(n,s,d,u)}e.press&&(i.pressCall=3.5,n.emit("press",{team:i.index}))}}function Kf(n,e){let t=n.ball,i=Ht(e.dir),r=t.x-i,s=t.z,a=Math.hypot(r,s)||1,o=Ue(a*.1,.7,3.6);return{x:i+r/a*o,z:Ue(s/a*o*1.4,-F.goalWidth/2+.6,F.goalWidth/2-.6)}}function Zf(n,e,t){let i=n.ball;if(i.owner||i.inNet||i.vx*-e.dir<7||i.lastTouch&&i.lastTouch.team===e.index||!(n.lastShot&&n.lastShot.team!==e.index&&n.time-n.lastShot.at<1.6))return null;let a=Ht(e.dir),o=(t.x-a)*e.dir,l=Us(i,1.4,1/60);for(let c of l)if((c.x-a)*e.dir<=o+.1)return Math.abs(c.z)>F.goalWidth/2+1||c.y>F.goalHeight+.6?null:c;return null}function Ru(n,e,t,i,r){n.state="dive",n.stateTime=0,n.dive={fromX:n.x,fromZ:n.z,toX:e,toZ:t,height:i,duration:r,side:Math.sign(t-n.z)||1}}function Cu(n,e,t){let i=e.players[0],r=n.ball;if(i.blind>0&&(i.blind-=t),i.state==="dive"||i.state==="stumble")return;if(r.owner===i){Jf(n,e,i,t);return}i.holdTimer=0;let s=Zf(n,e,i);if(s&&!e.shotRead){e.shotRead=!0;let l=Math.hypot(r.vx,r.vz),c=Math.abs(s.z-i.z),h=s.y>1.6?.08:0,d=Math.abs(s.z)>F.goalWidth/2-.8?.12:0,p=(e.isHuman&&!n.autopilot?Ln.normal.keeper:n.difficulty.keeper)-c*.055-Math.max(0,l-24)*.012-h-d;s.t<.22&&(p-=.1);let m=n.rng.chance(Ue(p,.08,.95)),g=Math.abs(s.z)<F.goalWidth/2&&s.y<F.goalHeight;if(m||!g){let f=Math.max(.12,Math.min(s.t,.42));c>.9||s.y>1.5?Ru(i,s.x,s.z,s.y,f):ct(i,s.x,s.z,!0),g||(i.blind=1.2)}else{i.blind=1.4;let v=n.rng.chance(.35)?-(s.z-i.z)*.7:(s.z-i.z)*.45,y=i.z+(Math.abs(v)<1.6?Math.sign(v||1)*1.9:v);Ru(i,i.x,Ue(y,-F.goalWidth/2,F.goalWidth/2),Math.min(s.y,1.5),Math.max(.2,Math.min(s.t,.45)))}n.emit("keeperRead",{keeper:i,save:m});return}if(s||(e.shotRead=!1),!r.owner&&r.y<2.2&&Vi(e.dir,r.x,r.z)){let l=Math.hypot(r.x-i.x,r.z-i.z),c=1/0;for(let h of n.teams[1-e.index].players)c=Math.min(c,Math.hypot(r.x-h.x,r.z-h.z));if(l<c*.85&&Math.hypot(r.vx,r.vz)<16){ct(i,r.x,r.z,!0);return}}let a=r.owner;if(a&&a.team!==e.index){let l=Ht(e.dir),c=Math.hypot(a.x-l,a.z);if(c<13&&Math.abs(a.z)<10){let h=!1;for(let d of e.players)d!==i&&(d.x-a.x)*-e.dir>0&&Math.hypot(d.x-a.x,d.z-a.z)<4&&(h=!0);if(!h){let d=Ue(1-c/13,0,.55);ct(i,l+(a.x-l)*d,a.z*d,!0),No(i,r.x,r.z,t);return}}}let o=Kf(n,e);ct(i,o.x,o.z,!1),No(i,r.x,r.z,t)}function Jf(n,e,t,i){t.holdTimer+=i;let r=Ht(e.dir);if(ct(t,r+e.dir*5,t.z*.5,!1),t.holdTimer<(e.isHuman&&n.humanKeeperWait?99:1.3))return;let s=n.teams[1-e.index].players,a=null,o=-1/0;for(let c of e.players){if(c===t)continue;let{lane:h,space:d}=ji(n,t.x,t.z,c,s),u=Math.hypot(c.x-t.x,c.z-t.z),p=Math.min(d,8)+Math.min(h,3)*1.5-u*.08;p>o&&(o=p,a=c)}if(t.holdTimer=0,!a)return;Math.hypot(a.x-t.x,a.z-t.z)>24?qt(n,t,a.x,a.z,a):Un(n,t,a),n.ball.y=we.radius+.4}function ei(n){let e=n>>>0||1,t=()=>{e=e+1831565813>>>0;let i=e;return i=Math.imul(i^i>>>15,i|1),i^=i+Math.imul(i^i>>>7,i|61),((i^i>>>14)>>>0)/4294967296};return{next:t,range:(i,r)=>i+(r-i)*t(),chance:i=>t()<i,pick:i=>i[Math.floor(t()*i.length)],wobble:()=>(t()+t()+t()-1.5)*1.15}}function Pu(n,e,t,i,r){let s=r.slots.map((a,o)=>gu(n,o,a,e.players[o],r.numbers[o]));return{index:n,def:e,dir:t,isHuman:i,formation:r,players:s,style:Gi(e),score:0,tactic:Gi(e).tactic,pressCall:0,pressers:new Set,shotRead:!1,stats:{shots:0,onTarget:0,possession:0,tackles:0,saves:0,corners:0,throws:0,goalKicks:0}}}function Hr({seed:n=1,humanTeam:e=0,difficulty:t="normal",clubs:i=[0,1],formations:r=[null,null],cupRound:s=null}={}){let a=[tt[i[0]],Kh(tt[i[0]],tt[i[1]])],o=a.map((c,h)=>Jn[r[h]]??Yh(c)),l={rng:ei(n),seed:n,tick:0,time:0,half:1,halfClock:0,phase:"kickoff",phaseTime:0,ball:ru(),teams:[Pu(0,a[0],1,e===0,o[0]),Pu(1,a[1],-1,e===1,o[1])],players:[],humanTeam:e,controlled:null,difficulty:Ln[t],difficultyKey:t,clubs:i,cupRound:s,goals:[],events:[],setPiece:null,pendingPass:null,pendingAssist:null,lastShot:null,firstKickoff:0,concededLast:1,matchTime:0,emit(c,h){l.events.push({type:c,...h,at:l.time})}};l.players=[...l.teams[0].players,...l.teams[1].players];for(let c of l.teams)for(let h of c.players)h.pace=c.isHuman?1:l.difficulty.pace*c.style.pace;return Fs(l,0),l.events.length=0,l}function Qf(n){let e=n.setPiece,t=e.taker,i=n.teams[e.team];if(t.vx=0,t.vz=0,n.ball.owner===t&&(n.ball.x=e.x,n.ball.z=e.z),i.isHuman&&!n.autopilot&&n.controlled===t&&n.phaseTime<8||n.phaseTime<Tt.setPieceDelay+(e.kind==="corner"?.6:0))return;let s=n.teams[1-e.team].players;if(e.kind==="kickoff"){Un(n,t,i.players[4],.7);return}if(e.kind==="corner"){let l=i.players.filter(h=>h!==t&&!h.isKeeper&&Ft(i,h.x)>50),c=l.length?n.rng.pick(l):i.players[6];qt(n,t,c.x+n.rng.wobble(),c.z*.8,c);return}let a=null,o=-1/0;for(let l of i.players){if(l===t||l.isKeeper)continue;let c=Math.hypot(l.x-t.x,l.z-t.z);if(e.kind==="throw"&&c>18)continue;let{lane:h,space:d}=ji(n,t.x,t.z,l,s),u=Math.min(d,7)+Math.min(h,3)*1.4+Ft(i,l.x)*.05-c*.05;u>o&&(o=u,a=l)}a||(a=i.players[4]),e.kind==="goalkick"?qt(n,t,a.x,a.z,a):(Un(n,t,a,.8),n.ball.vy=3.2,n.ball.y=1.8)}function em(n){let e=n.goals[n.goals.length-1],t=n.teams[e.team],i=n.players.find(a=>a.celebrate>0)||t.players[6],r=Math.sign(n.ball.x||1)*(F.halfLength-3),s=Math.sign(i.z||1)*(F.halfWidth-3);for(let a of n.players)a.state==="run"&&(a===i?ct(a,r,s,!0):a.team===e.team&&!a.isKeeper?ct(a,i.x-Math.cos(a.slot)*1.6,i.z-Math.sin(a.slot)*1.6,!0):ct(a,a.x*.98,a.z*.98,!1))}function tm(n){let e=n.teams[n.humanTeam>=0?n.humanTeam:0],t=n.ball;if(t.owner&&t.owner.team===e.index&&!t.owner.isKeeper){n.controlled=t.owner;return}if(t.intended&&t.intended.team===e.index&&!t.intended.isKeeper){n.controlled=t.intended;return}if(n.controlled&&n.switchCooldown>0){n.switchCooldown-=1/60;return}let i=null,r=1/0;for(let s of e.players){if(s.isKeeper)continue;let a=Math.hypot(s.x-t.x,s.z-t.z);a<r&&(r=a,i=s)}i!==n.controlled&&(n.controlled=i,n.switchCooldown=1)}function Dn(n,e,t){n.tick+=1,n.time+=e;let i=n.ball,r=n.phase==="play"||n.phase==="kickoff"||n.phase==="setpiece";if(r){n.autopilot?tm(n):n.humanTeam>=0&&Au(n,t,e);let s=n.autopilot?null:n.controlled;for(let a of n.teams)bu(n,a,e,a.isHuman?s:null),Cu(n,a,e);n.phase==="play"&&i.owner&&i.owner!==s&&!i.owner.isKeeper&&wu(n,i.owner,e),n.phase!=="play"&&(i.owner===n.setPiece.taker&&Qf(n),i.owner||(n.phase="play",n.phaseTime=0))}else if(n.phase==="goal")em(n);else for(let s of n.players)ct(s,s.x,s.z,!1);for(let s of n.players){if(r&&n.phase!=="play"&&n.setPiece&&s===n.setPiece.taker){s.vx=0,s.vz=0;continue}yu(s,e,i.owner===s)}au(n,e),Uo(i,e),n.phase==="play"&&(fu(n),su(n),mu(n)),xu(n.players),Eu(n,e),n.matchTime=n.halfClock}var Gd=1,Vd=2;var nm=0,Zc=1,In=2;var io=2;var Ai=100,im=101,rm=102;var sm=200,am=201,om=202,lm=203,bl=204,Sl=205,cm=206,hm=207,um=208,dm=209,pm=210,fm=211,mm=212,gm=213,vm=214,ym=0,xm=1,_m=2,Mm=3,bm=4,Sm=5,Tm=6,Em=7;var Wd=4;var Xd=300,gr=301,vr=302,Tl=303,El=304,ro=306,Xn=1e3,rs=1001,wl=1002,Kt=1003,wm=1004;var Gs=1005;var Gn=1006,Bo=1007;var dr=1008;var li=1009,jd=1010,qd=1011,ss=1012,Jc=1013,Pi=1014,Rn=1015,_s=1016,Qc=1017,eh=1018,yr=1020,Yd=35902,$d=1021,Kd=1022,Cn=1023,Zd=1024,Jd=1025,as=1026,xr=1027,th=1028,nh=1029,Qd=1030,ih=1031;var rh=1033,ba=33776,Sa=33777,Ta=33778,Ea=33779,Al=35840,Rl=35841,Cl=35842,Pl=35843,Il=36196,Ll=37492,Ul=37496,Dl=37808,Nl=37809,Ol=37810,zl=37811,Fl=37812,Bl=37813,kl=37814,Hl=37815,Gl=37816,Vl=37817,Wl=37818,Xl=37819,jl=37820,ql=37821,wa=36492,Yl=36494,$l=36495,ep=36283,Kl=36284,Zl=36285,Jl=36286;var Ra=2300,Ql=2301,ko=2302,Iu=2400,Lu=2401,Uu=2402;var ur="",qe="srgb",Ar="srgb-linear",so="linear",Ke="srgb";var qi=7680;var Am=512,Rm=513,Cm=514,Pm=515,Im=516,Lm=517,Um=518,Dm=519,ec=35044;var Du="300 es",_r=2e3,Ca=2001,ci=class{addEventListener(e,t){this._listeners===void 0&&(this._listeners={});let i=this._listeners;i[e]===void 0&&(i[e]=[]),i[e].indexOf(t)===-1&&i[e].push(t)}hasEventListener(e,t){if(this._listeners===void 0)return!1;let i=this._listeners;return i[e]!==void 0&&i[e].indexOf(t)!==-1}removeEventListener(e,t){if(this._listeners===void 0)return;let i=this._listeners[e];if(i!==void 0){let r=i.indexOf(t);r!==-1&&i.splice(r,1)}}dispatchEvent(e){if(this._listeners===void 0)return;let t=this._listeners[e.type];if(t!==void 0){e.target=this;let i=t.slice(0);for(let r=0,s=i.length;r<s;r++)i[r].call(this,e);e.target=null}}},It=["00","01","02","03","04","05","06","07","08","09","0a","0b","0c","0d","0e","0f","10","11","12","13","14","15","16","17","18","19","1a","1b","1c","1d","1e","1f","20","21","22","23","24","25","26","27","28","29","2a","2b","2c","2d","2e","2f","30","31","32","33","34","35","36","37","38","39","3a","3b","3c","3d","3e","3f","40","41","42","43","44","45","46","47","48","49","4a","4b","4c","4d","4e","4f","50","51","52","53","54","55","56","57","58","59","5a","5b","5c","5d","5e","5f","60","61","62","63","64","65","66","67","68","69","6a","6b","6c","6d","6e","6f","70","71","72","73","74","75","76","77","78","79","7a","7b","7c","7d","7e","7f","80","81","82","83","84","85","86","87","88","89","8a","8b","8c","8d","8e","8f","90","91","92","93","94","95","96","97","98","99","9a","9b","9c","9d","9e","9f","a0","a1","a2","a3","a4","a5","a6","a7","a8","a9","aa","ab","ac","ad","ae","af","b0","b1","b2","b3","b4","b5","b6","b7","b8","b9","ba","bb","bc","bd","be","bf","c0","c1","c2","c3","c4","c5","c6","c7","c8","c9","ca","cb","cc","cd","ce","cf","d0","d1","d2","d3","d4","d5","d6","d7","d8","d9","da","db","dc","dd","de","df","e0","e1","e2","e3","e4","e5","e6","e7","e8","e9","ea","eb","ec","ed","ee","ef","f0","f1","f2","f3","f4","f5","f6","f7","f8","f9","fa","fb","fc","fd","fe","ff"];var Aa=Math.PI/180,tc=180/Math.PI;function Vn(){let n=4294967295*Math.random()|0,e=4294967295*Math.random()|0,t=4294967295*Math.random()|0,i=4294967295*Math.random()|0;return(It[255&n]+It[n>>8&255]+It[n>>16&255]+It[n>>24&255]+"-"+It[255&e]+It[e>>8&255]+"-"+It[e>>16&15|64]+It[e>>24&255]+"-"+It[63&t|128]+It[t>>8&255]+"-"+It[t>>16&255]+It[t>>24&255]+It[255&i]+It[i>>8&255]+It[i>>16&255]+It[i>>24&255]).toLowerCase()}function Ct(n,e,t){return Math.max(e,Math.min(t,n))}function Nm(n,e){return(n%e+e)%e}function Ho(n,e,t){return(1-t)*n+t*e}function An(n,e){switch(e.constructor){case Float32Array:return n;case Uint32Array:return n/4294967295;case Uint16Array:return n/65535;case Uint8Array:return n/255;case Int32Array:return Math.max(n/2147483647,-1);case Int16Array:return Math.max(n/32767,-1);case Int8Array:return Math.max(n/127,-1);default:throw new Error("Invalid component type.")}}function Ze(n,e){switch(e.constructor){case Float32Array:return n;case Uint32Array:return Math.round(4294967295*n);case Uint16Array:return Math.round(65535*n);case Uint8Array:return Math.round(255*n);case Int32Array:return Math.round(2147483647*n);case Int16Array:return Math.round(32767*n);case Int8Array:return Math.round(127*n);default:throw new Error("Invalid component type.")}}var ne=class n{constructor(e=0,t=0){n.prototype.isVector2=!0,this.x=e,this.y=t}get width(){return this.x}set width(e){this.x=e}get height(){return this.y}set height(e){this.y=e}set(e,t){return this.x=e,this.y=t,this}setScalar(e){return this.x=e,this.y=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;default:throw new Error("index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;default:throw new Error("index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y)}copy(e){return this.x=e.x,this.y=e.y,this}add(e){return this.x+=e.x,this.y+=e.y,this}addScalar(e){return this.x+=e,this.y+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this}subScalar(e){return this.x-=e,this.y-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this}multiply(e){return this.x*=e.x,this.y*=e.y,this}multiplyScalar(e){return this.x*=e,this.y*=e,this}divide(e){return this.x/=e.x,this.y/=e.y,this}divideScalar(e){return this.multiplyScalar(1/e)}applyMatrix3(e){let t=this.x,i=this.y,r=e.elements;return this.x=r[0]*t+r[3]*i+r[6],this.y=r[1]*t+r[4]*i+r[7],this}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this}clamp(e,t){return this.x=Math.max(e.x,Math.min(t.x,this.x)),this.y=Math.max(e.y,Math.min(t.y,this.y)),this}clampScalar(e,t){return this.x=Math.max(e,Math.min(t,this.x)),this.y=Math.max(e,Math.min(t,this.y)),this}clampLength(e,t){let i=this.length();return this.divideScalar(i||1).multiplyScalar(Math.max(e,Math.min(t,i)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this}negate(){return this.x=-this.x,this.y=-this.y,this}dot(e){return this.x*e.x+this.y*e.y}cross(e){return this.x*e.y-this.y*e.x}lengthSq(){return this.x*this.x+this.y*this.y}length(){return Math.sqrt(this.x*this.x+this.y*this.y)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)}normalize(){return this.divideScalar(this.length()||1)}angle(){return Math.atan2(-this.y,-this.x)+Math.PI}angleTo(e){let t=Math.sqrt(this.lengthSq()*e.lengthSq());if(t===0)return Math.PI/2;let i=this.dot(e)/t;return Math.acos(Ct(i,-1,1))}distanceTo(e){return Math.sqrt(this.distanceToSquared(e))}distanceToSquared(e){let t=this.x-e.x,i=this.y-e.y;return t*t+i*i}manhattanDistanceTo(e){return Math.abs(this.x-e.x)+Math.abs(this.y-e.y)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this}lerpVectors(e,t,i){return this.x=e.x+(t.x-e.x)*i,this.y=e.y+(t.y-e.y)*i,this}equals(e){return e.x===this.x&&e.y===this.y}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this}rotateAround(e,t){let i=Math.cos(t),r=Math.sin(t),s=this.x-e.x,a=this.y-e.y;return this.x=s*i-a*r+e.x,this.y=s*r+a*i+e.y,this}random(){return this.x=Math.random(),this.y=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y}},Ie=class n{constructor(e,t,i,r,s,a,o,l,c){n.prototype.isMatrix3=!0,this.elements=[1,0,0,0,1,0,0,0,1],e!==void 0&&this.set(e,t,i,r,s,a,o,l,c)}set(e,t,i,r,s,a,o,l,c){let h=this.elements;return h[0]=e,h[1]=r,h[2]=o,h[3]=t,h[4]=s,h[5]=l,h[6]=i,h[7]=a,h[8]=c,this}identity(){return this.set(1,0,0,0,1,0,0,0,1),this}copy(e){let t=this.elements,i=e.elements;return t[0]=i[0],t[1]=i[1],t[2]=i[2],t[3]=i[3],t[4]=i[4],t[5]=i[5],t[6]=i[6],t[7]=i[7],t[8]=i[8],this}extractBasis(e,t,i){return e.setFromMatrix3Column(this,0),t.setFromMatrix3Column(this,1),i.setFromMatrix3Column(this,2),this}setFromMatrix4(e){let t=e.elements;return this.set(t[0],t[4],t[8],t[1],t[5],t[9],t[2],t[6],t[10]),this}multiply(e){return this.multiplyMatrices(this,e)}premultiply(e){return this.multiplyMatrices(e,this)}multiplyMatrices(e,t){let i=e.elements,r=t.elements,s=this.elements,a=i[0],o=i[3],l=i[6],c=i[1],h=i[4],d=i[7],u=i[2],p=i[5],m=i[8],g=r[0],f=r[3],v=r[6],y=r[1],x=r[4],_=r[7],M=r[2],T=r[5],C=r[8];return s[0]=a*g+o*y+l*M,s[3]=a*f+o*x+l*T,s[6]=a*v+o*_+l*C,s[1]=c*g+h*y+d*M,s[4]=c*f+h*x+d*T,s[7]=c*v+h*_+d*C,s[2]=u*g+p*y+m*M,s[5]=u*f+p*x+m*T,s[8]=u*v+p*_+m*C,this}multiplyScalar(e){let t=this.elements;return t[0]*=e,t[3]*=e,t[6]*=e,t[1]*=e,t[4]*=e,t[7]*=e,t[2]*=e,t[5]*=e,t[8]*=e,this}determinant(){let e=this.elements,t=e[0],i=e[1],r=e[2],s=e[3],a=e[4],o=e[5],l=e[6],c=e[7],h=e[8];return t*a*h-t*o*c-i*s*h+i*o*l+r*s*c-r*a*l}invert(){let e=this.elements,t=e[0],i=e[1],r=e[2],s=e[3],a=e[4],o=e[5],l=e[6],c=e[7],h=e[8],d=h*a-o*c,u=o*l-h*s,p=c*s-a*l,m=t*d+i*u+r*p;if(m===0)return this.set(0,0,0,0,0,0,0,0,0);let g=1/m;return e[0]=d*g,e[1]=(r*c-h*i)*g,e[2]=(o*i-r*a)*g,e[3]=u*g,e[4]=(h*t-r*l)*g,e[5]=(r*s-o*t)*g,e[6]=p*g,e[7]=(i*l-c*t)*g,e[8]=(a*t-i*s)*g,this}transpose(){let e,t=this.elements;return e=t[1],t[1]=t[3],t[3]=e,e=t[2],t[2]=t[6],t[6]=e,e=t[5],t[5]=t[7],t[7]=e,this}getNormalMatrix(e){return this.setFromMatrix4(e).invert().transpose()}transposeIntoArray(e){let t=this.elements;return e[0]=t[0],e[1]=t[3],e[2]=t[6],e[3]=t[1],e[4]=t[4],e[5]=t[7],e[6]=t[2],e[7]=t[5],e[8]=t[8],this}setUvTransform(e,t,i,r,s,a,o){let l=Math.cos(s),c=Math.sin(s);return this.set(i*l,i*c,-i*(l*a+c*o)+a+e,-r*c,r*l,-r*(-c*a+l*o)+o+t,0,0,1),this}scale(e,t){return this.premultiply(Go.makeScale(e,t)),this}rotate(e){return this.premultiply(Go.makeRotation(-e)),this}translate(e,t){return this.premultiply(Go.makeTranslation(e,t)),this}makeTranslation(e,t){return e.isVector2?this.set(1,0,e.x,0,1,e.y,0,0,1):this.set(1,0,e,0,1,t,0,0,1),this}makeRotation(e){let t=Math.cos(e),i=Math.sin(e);return this.set(t,-i,0,i,t,0,0,0,1),this}makeScale(e,t){return this.set(e,0,0,0,t,0,0,0,1),this}equals(e){let t=this.elements,i=e.elements;for(let r=0;r<9;r++)if(t[r]!==i[r])return!1;return!0}fromArray(e,t=0){for(let i=0;i<9;i++)this.elements[i]=e[i+t];return this}toArray(e=[],t=0){let i=this.elements;return e[t]=i[0],e[t+1]=i[1],e[t+2]=i[2],e[t+3]=i[3],e[t+4]=i[4],e[t+5]=i[5],e[t+6]=i[6],e[t+7]=i[7],e[t+8]=i[8],e}clone(){return new this.constructor().fromArray(this.elements)}},Go=new Ie;function tp(n){for(let e=n.length-1;e>=0;--e)if(n[e]>=65535)return!0;return!1}function Pa(n){return document.createElementNS("http://www.w3.org/1999/xhtml",n)}function Om(){let n=Pa("canvas");return n.style.display="block",n}var Nu={};function es(n){n in Nu||(Nu[n]=!0,console.warn(n))}var Xe={enabled:!0,workingColorSpace:Ar,spaces:{},convert:function(n,e,t){return this.enabled!==!1&&e!==t&&e&&t&&(this.spaces[e].transfer===Ke&&(n.r=Wn(n.r),n.g=Wn(n.g),n.b=Wn(n.b)),this.spaces[e].primaries!==this.spaces[t].primaries&&(n.applyMatrix3(this.spaces[e].toXYZ),n.applyMatrix3(this.spaces[t].fromXYZ)),this.spaces[t].transfer===Ke&&(n.r=fr(n.r),n.g=fr(n.g),n.b=fr(n.b))),n},fromWorkingColorSpace:function(n,e){return this.convert(n,this.workingColorSpace,e)},toWorkingColorSpace:function(n,e){return this.convert(n,e,this.workingColorSpace)},getPrimaries:function(n){return this.spaces[n].primaries},getTransfer:function(n){return n===ur?so:this.spaces[n].transfer},getLuminanceCoefficients:function(n,e=this.workingColorSpace){return n.fromArray(this.spaces[e].luminanceCoefficients)},define:function(n){Object.assign(this.spaces,n)},_getMatrix:function(n,e,t){return n.copy(this.spaces[e].toXYZ).multiply(this.spaces[t].fromXYZ)},_getDrawingBufferColorSpace:function(n){return this.spaces[n].outputColorSpaceConfig.drawingBufferColorSpace},_getUnpackColorSpace:function(n=this.workingColorSpace){return this.spaces[n].workingColorSpaceConfig.unpackColorSpace}};function Wn(n){return n<.04045?.0773993808*n:Math.pow(.9478672986*n+.0521327014,2.4)}function fr(n){return n<.0031308?12.92*n:1.055*Math.pow(n,.41666)-.055}var Ou=[.64,.33,.3,.6,.15,.06],zu=[.2126,.7152,.0722],Fu=[.3127,.329],Bu=new Ie().set(.4123908,.3575843,.1804808,.212639,.7151687,.0721923,.0193308,.1191948,.9505322),ku=new Ie().set(3.2409699,-1.5373832,-.4986108,-.9692436,1.8759675,.0415551,.0556301,-.203977,1.0569715),Yi;Xe.define({[Ar]:{primaries:Ou,whitePoint:Fu,transfer:so,toXYZ:Bu,fromXYZ:ku,luminanceCoefficients:zu,workingColorSpaceConfig:{unpackColorSpace:qe},outputColorSpaceConfig:{drawingBufferColorSpace:qe}},[qe]:{primaries:Ou,whitePoint:Fu,transfer:Ke,toXYZ:Bu,fromXYZ:ku,luminanceCoefficients:zu,outputColorSpaceConfig:{drawingBufferColorSpace:qe}}});var nc=class{static getDataURL(e){if(/^data:/i.test(e.src)||typeof HTMLCanvasElement>"u")return e.src;let t;if(e instanceof HTMLCanvasElement)t=e;else{Yi===void 0&&(Yi=Pa("canvas")),Yi.width=e.width,Yi.height=e.height;let i=Yi.getContext("2d");e instanceof ImageData?i.putImageData(e,0,0):i.drawImage(e,0,0,e.width,e.height),t=Yi}return t.width>2048||t.height>2048?(console.warn("THREE.ImageUtils.getDataURL: Image converted to jpg for performance reasons",e),t.toDataURL("image/jpeg",.6)):t.toDataURL("image/png")}static sRGBToLinear(e){if(typeof HTMLImageElement<"u"&&e instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&e instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&e instanceof ImageBitmap){let t=Pa("canvas");t.width=e.width,t.height=e.height;let i=t.getContext("2d");i.drawImage(e,0,0,e.width,e.height);let r=i.getImageData(0,0,e.width,e.height),s=r.data;for(let a=0;a<s.length;a++)s[a]=255*Wn(s[a]/255);return i.putImageData(r,0,0),t}if(e.data){let t=e.data.slice(0);for(let i=0;i<t.length;i++)t instanceof Uint8Array||t instanceof Uint8ClampedArray?t[i]=Math.floor(255*Wn(t[i]/255)):t[i]=Wn(t[i]);return{data:t,width:e.width,height:e.height}}return console.warn("THREE.ImageUtils.sRGBToLinear(): Unsupported image type. No color space conversion applied."),e}},zm=0,Ia=class{constructor(e=null){this.isSource=!0,Object.defineProperty(this,"id",{value:zm++}),this.uuid=Vn(),this.data=e,this.dataReady=!0,this.version=0}set needsUpdate(e){e===!0&&this.version++}toJSON(e){let t=e===void 0||typeof e=="string";if(!t&&e.images[this.uuid]!==void 0)return e.images[this.uuid];let i={uuid:this.uuid,url:""},r=this.data;if(r!==null){let s;if(Array.isArray(r)){s=[];for(let a=0,o=r.length;a<o;a++)r[a].isDataTexture?s.push(Vo(r[a].image)):s.push(Vo(r[a]))}else s=Vo(r);i.url=s}return t||(e.images[this.uuid]=i),i}};function Vo(n){return typeof HTMLImageElement<"u"&&n instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&n instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&n instanceof ImageBitmap?nc.getDataURL(n):n.data?{data:Array.from(n.data),width:n.width,height:n.height,type:n.data.constructor.name}:(console.warn("THREE.Texture: Unable to serialize Texture."),{})}var Fm=0,Gt=class n extends ci{constructor(e=n.DEFAULT_IMAGE,t=n.DEFAULT_MAPPING,i=1001,r=1001,s=1006,a=1008,o=1023,l=1009,c=n.DEFAULT_ANISOTROPY,h=""){super(),this.isTexture=!0,Object.defineProperty(this,"id",{value:Fm++}),this.uuid=Vn(),this.name="",this.source=new Ia(e),this.mipmaps=[],this.mapping=t,this.channel=0,this.wrapS=i,this.wrapT=r,this.magFilter=s,this.minFilter=a,this.anisotropy=c,this.format=o,this.internalFormat=null,this.type=l,this.offset=new ne(0,0),this.repeat=new ne(1,1),this.center=new ne(0,0),this.rotation=0,this.matrixAutoUpdate=!0,this.matrix=new Ie,this.generateMipmaps=!0,this.premultiplyAlpha=!1,this.flipY=!0,this.unpackAlignment=4,this.colorSpace=h,this.userData={},this.version=0,this.onUpdate=null,this.isRenderTargetTexture=!1,this.pmremVersion=0}get image(){return this.source.data}set image(e=null){this.source.data=e}updateMatrix(){this.matrix.setUvTransform(this.offset.x,this.offset.y,this.repeat.x,this.repeat.y,this.rotation,this.center.x,this.center.y)}clone(){return new this.constructor().copy(this)}copy(e){return this.name=e.name,this.source=e.source,this.mipmaps=e.mipmaps.slice(0),this.mapping=e.mapping,this.channel=e.channel,this.wrapS=e.wrapS,this.wrapT=e.wrapT,this.magFilter=e.magFilter,this.minFilter=e.minFilter,this.anisotropy=e.anisotropy,this.format=e.format,this.internalFormat=e.internalFormat,this.type=e.type,this.offset.copy(e.offset),this.repeat.copy(e.repeat),this.center.copy(e.center),this.rotation=e.rotation,this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrix.copy(e.matrix),this.generateMipmaps=e.generateMipmaps,this.premultiplyAlpha=e.premultiplyAlpha,this.flipY=e.flipY,this.unpackAlignment=e.unpackAlignment,this.colorSpace=e.colorSpace,this.userData=JSON.parse(JSON.stringify(e.userData)),this.needsUpdate=!0,this}toJSON(e){let t=e===void 0||typeof e=="string";if(!t&&e.textures[this.uuid]!==void 0)return e.textures[this.uuid];let i={metadata:{version:4.6,type:"Texture",generator:"Texture.toJSON"},uuid:this.uuid,name:this.name,image:this.source.toJSON(e).uuid,mapping:this.mapping,channel:this.channel,repeat:[this.repeat.x,this.repeat.y],offset:[this.offset.x,this.offset.y],center:[this.center.x,this.center.y],rotation:this.rotation,wrap:[this.wrapS,this.wrapT],format:this.format,internalFormat:this.internalFormat,type:this.type,colorSpace:this.colorSpace,minFilter:this.minFilter,magFilter:this.magFilter,anisotropy:this.anisotropy,flipY:this.flipY,generateMipmaps:this.generateMipmaps,premultiplyAlpha:this.premultiplyAlpha,unpackAlignment:this.unpackAlignment};return Object.keys(this.userData).length>0&&(i.userData=this.userData),t||(e.textures[this.uuid]=i),i}dispose(){this.dispatchEvent({type:"dispose"})}transformUv(e){if(this.mapping!==Xd)return e;if(e.applyMatrix3(this.matrix),e.x<0||e.x>1)switch(this.wrapS){case Xn:e.x=e.x-Math.floor(e.x);break;case rs:e.x=e.x<0?0:1;break;case wl:Math.abs(Math.floor(e.x)%2)===1?e.x=Math.ceil(e.x)-e.x:e.x=e.x-Math.floor(e.x)}if(e.y<0||e.y>1)switch(this.wrapT){case Xn:e.y=e.y-Math.floor(e.y);break;case rs:e.y=e.y<0?0:1;break;case wl:Math.abs(Math.floor(e.y)%2)===1?e.y=Math.ceil(e.y)-e.y:e.y=e.y-Math.floor(e.y)}return this.flipY&&(e.y=1-e.y),e}set needsUpdate(e){e===!0&&(this.version++,this.source.needsUpdate=!0)}set needsPMREMUpdate(e){e===!0&&this.pmremVersion++}};Gt.DEFAULT_IMAGE=null,Gt.DEFAULT_MAPPING=Xd,Gt.DEFAULT_ANISOTROPY=1;var Ye=class n{constructor(e=0,t=0,i=0,r=1){n.prototype.isVector4=!0,this.x=e,this.y=t,this.z=i,this.w=r}get width(){return this.z}set width(e){this.z=e}get height(){return this.w}set height(e){this.w=e}set(e,t,i,r){return this.x=e,this.y=t,this.z=i,this.w=r,this}setScalar(e){return this.x=e,this.y=e,this.z=e,this.w=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setZ(e){return this.z=e,this}setW(e){return this.w=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;case 2:this.z=t;break;case 3:this.w=t;break;default:throw new Error("index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;case 2:return this.z;case 3:return this.w;default:throw new Error("index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y,this.z,this.w)}copy(e){return this.x=e.x,this.y=e.y,this.z=e.z,this.w=e.w!==void 0?e.w:1,this}add(e){return this.x+=e.x,this.y+=e.y,this.z+=e.z,this.w+=e.w,this}addScalar(e){return this.x+=e,this.y+=e,this.z+=e,this.w+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this.z=e.z+t.z,this.w=e.w+t.w,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this.z+=e.z*t,this.w+=e.w*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this.z-=e.z,this.w-=e.w,this}subScalar(e){return this.x-=e,this.y-=e,this.z-=e,this.w-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this.z=e.z-t.z,this.w=e.w-t.w,this}multiply(e){return this.x*=e.x,this.y*=e.y,this.z*=e.z,this.w*=e.w,this}multiplyScalar(e){return this.x*=e,this.y*=e,this.z*=e,this.w*=e,this}applyMatrix4(e){let t=this.x,i=this.y,r=this.z,s=this.w,a=e.elements;return this.x=a[0]*t+a[4]*i+a[8]*r+a[12]*s,this.y=a[1]*t+a[5]*i+a[9]*r+a[13]*s,this.z=a[2]*t+a[6]*i+a[10]*r+a[14]*s,this.w=a[3]*t+a[7]*i+a[11]*r+a[15]*s,this}divide(e){return this.x/=e.x,this.y/=e.y,this.z/=e.z,this.w/=e.w,this}divideScalar(e){return this.multiplyScalar(1/e)}setAxisAngleFromQuaternion(e){this.w=2*Math.acos(e.w);let t=Math.sqrt(1-e.w*e.w);return t<1e-4?(this.x=1,this.y=0,this.z=0):(this.x=e.x/t,this.y=e.y/t,this.z=e.z/t),this}setAxisAngleFromRotationMatrix(e){let t,i,r,s,l=e.elements,c=l[0],h=l[4],d=l[8],u=l[1],p=l[5],m=l[9],g=l[2],f=l[6],v=l[10];if(Math.abs(h-u)<.01&&Math.abs(d-g)<.01&&Math.abs(m-f)<.01){if(Math.abs(h+u)<.1&&Math.abs(d+g)<.1&&Math.abs(m+f)<.1&&Math.abs(c+p+v-3)<.1)return this.set(1,0,0,0),this;t=Math.PI;let x=(c+1)/2,_=(p+1)/2,M=(v+1)/2,T=(h+u)/4,C=(d+g)/4,I=(m+f)/4;return x>_&&x>M?x<.01?(i=0,r=.707106781,s=.707106781):(i=Math.sqrt(x),r=T/i,s=C/i):_>M?_<.01?(i=.707106781,r=0,s=.707106781):(r=Math.sqrt(_),i=T/r,s=I/r):M<.01?(i=.707106781,r=.707106781,s=0):(s=Math.sqrt(M),i=C/s,r=I/s),this.set(i,r,s,t),this}let y=Math.sqrt((f-m)*(f-m)+(d-g)*(d-g)+(u-h)*(u-h));return Math.abs(y)<.001&&(y=1),this.x=(f-m)/y,this.y=(d-g)/y,this.z=(u-h)/y,this.w=Math.acos((c+p+v-1)/2),this}setFromMatrixPosition(e){let t=e.elements;return this.x=t[12],this.y=t[13],this.z=t[14],this.w=t[15],this}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this.z=Math.min(this.z,e.z),this.w=Math.min(this.w,e.w),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this.z=Math.max(this.z,e.z),this.w=Math.max(this.w,e.w),this}clamp(e,t){return this.x=Math.max(e.x,Math.min(t.x,this.x)),this.y=Math.max(e.y,Math.min(t.y,this.y)),this.z=Math.max(e.z,Math.min(t.z,this.z)),this.w=Math.max(e.w,Math.min(t.w,this.w)),this}clampScalar(e,t){return this.x=Math.max(e,Math.min(t,this.x)),this.y=Math.max(e,Math.min(t,this.y)),this.z=Math.max(e,Math.min(t,this.z)),this.w=Math.max(e,Math.min(t,this.w)),this}clampLength(e,t){let i=this.length();return this.divideScalar(i||1).multiplyScalar(Math.max(e,Math.min(t,i)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this.w=Math.floor(this.w),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this.w=Math.ceil(this.w),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this.w=Math.round(this.w),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this.w=Math.trunc(this.w),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this.w=-this.w,this}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z+this.w*e.w}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)+Math.abs(this.w)}normalize(){return this.divideScalar(this.length()||1)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this.z+=(e.z-this.z)*t,this.w+=(e.w-this.w)*t,this}lerpVectors(e,t,i){return this.x=e.x+(t.x-e.x)*i,this.y=e.y+(t.y-e.y)*i,this.z=e.z+(t.z-e.z)*i,this.w=e.w+(t.w-e.w)*i,this}equals(e){return e.x===this.x&&e.y===this.y&&e.z===this.z&&e.w===this.w}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this.z=e[t+2],this.w=e[t+3],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e[t+2]=this.z,e[t+3]=this.w,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this.z=e.getZ(t),this.w=e.getW(t),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this.w=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z,yield this.w}},ic=class extends ci{constructor(e=1,t=1,i={}){super(),this.isRenderTarget=!0,this.width=e,this.height=t,this.depth=1,this.scissor=new Ye(0,0,e,t),this.scissorTest=!1,this.viewport=new Ye(0,0,e,t);let r={width:e,height:t,depth:1};i=Object.assign({generateMipmaps:!1,internalFormat:null,minFilter:Gn,depthBuffer:!0,stencilBuffer:!1,resolveDepthBuffer:!0,resolveStencilBuffer:!0,depthTexture:null,samples:0,count:1},i);let s=new Gt(r,i.mapping,i.wrapS,i.wrapT,i.magFilter,i.minFilter,i.format,i.type,i.anisotropy,i.colorSpace);s.flipY=!1,s.generateMipmaps=i.generateMipmaps,s.internalFormat=i.internalFormat,this.textures=[];let a=i.count;for(let o=0;o<a;o++)this.textures[o]=s.clone(),this.textures[o].isRenderTargetTexture=!0;this.depthBuffer=i.depthBuffer,this.stencilBuffer=i.stencilBuffer,this.resolveDepthBuffer=i.resolveDepthBuffer,this.resolveStencilBuffer=i.resolveStencilBuffer,this.depthTexture=i.depthTexture,this.samples=i.samples}get texture(){return this.textures[0]}set texture(e){this.textures[0]=e}setSize(e,t,i=1){if(this.width!==e||this.height!==t||this.depth!==i){this.width=e,this.height=t,this.depth=i;for(let r=0,s=this.textures.length;r<s;r++)this.textures[r].image.width=e,this.textures[r].image.height=t,this.textures[r].image.depth=i;this.dispose()}this.viewport.set(0,0,e,t),this.scissor.set(0,0,e,t)}clone(){return new this.constructor().copy(this)}copy(e){this.width=e.width,this.height=e.height,this.depth=e.depth,this.scissor.copy(e.scissor),this.scissorTest=e.scissorTest,this.viewport.copy(e.viewport),this.textures.length=0;for(let i=0,r=e.textures.length;i<r;i++)this.textures[i]=e.textures[i].clone(),this.textures[i].isRenderTargetTexture=!0;let t=Object.assign({},e.texture.image);return this.texture.source=new Ia(t),this.depthBuffer=e.depthBuffer,this.stencilBuffer=e.stencilBuffer,this.resolveDepthBuffer=e.resolveDepthBuffer,this.resolveStencilBuffer=e.resolveStencilBuffer,e.depthTexture!==null&&(this.depthTexture=e.depthTexture.clone()),this.samples=e.samples,this}dispose(){this.dispatchEvent({type:"dispose"})}},jn=class extends ic{constructor(e=1,t=1,i={}){super(e,t,i),this.isWebGLRenderTarget=!0}},La=class extends Gt{constructor(e=null,t=1,i=1,r=1){super(null),this.isDataArrayTexture=!0,this.image={data:e,width:t,height:i,depth:r},this.magFilter=Kt,this.minFilter=Kt,this.wrapR=rs,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1,this.layerUpdates=new Set}addLayerUpdate(e){this.layerUpdates.add(e)}clearLayerUpdates(){this.layerUpdates.clear()}};var rc=class extends Gt{constructor(e=null,t=1,i=1,r=1){super(null),this.isData3DTexture=!0,this.image={data:e,width:t,height:i,depth:r},this.magFilter=Kt,this.minFilter=Kt,this.wrapR=rs,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}};var Vt=class{constructor(e=0,t=0,i=0,r=1){this.isQuaternion=!0,this._x=e,this._y=t,this._z=i,this._w=r}static slerpFlat(e,t,i,r,s,a,o){let l=i[r+0],c=i[r+1],h=i[r+2],d=i[r+3],u=s[a+0],p=s[a+1],m=s[a+2],g=s[a+3];if(o===0)return e[t+0]=l,e[t+1]=c,e[t+2]=h,void(e[t+3]=d);if(o===1)return e[t+0]=u,e[t+1]=p,e[t+2]=m,void(e[t+3]=g);if(d!==g||l!==u||c!==p||h!==m){let f=1-o,v=l*u+c*p+h*m+d*g,y=v>=0?1:-1,x=1-v*v;if(x>Number.EPSILON){let M=Math.sqrt(x),T=Math.atan2(M,v*y);f=Math.sin(f*T)/M,o=Math.sin(o*T)/M}let _=o*y;if(l=l*f+u*_,c=c*f+p*_,h=h*f+m*_,d=d*f+g*_,f===1-o){let M=1/Math.sqrt(l*l+c*c+h*h+d*d);l*=M,c*=M,h*=M,d*=M}}e[t]=l,e[t+1]=c,e[t+2]=h,e[t+3]=d}static multiplyQuaternionsFlat(e,t,i,r,s,a){let o=i[r],l=i[r+1],c=i[r+2],h=i[r+3],d=s[a],u=s[a+1],p=s[a+2],m=s[a+3];return e[t]=o*m+h*d+l*p-c*u,e[t+1]=l*m+h*u+c*d-o*p,e[t+2]=c*m+h*p+o*u-l*d,e[t+3]=h*m-o*d-l*u-c*p,e}get x(){return this._x}set x(e){this._x=e,this._onChangeCallback()}get y(){return this._y}set y(e){this._y=e,this._onChangeCallback()}get z(){return this._z}set z(e){this._z=e,this._onChangeCallback()}get w(){return this._w}set w(e){this._w=e,this._onChangeCallback()}set(e,t,i,r){return this._x=e,this._y=t,this._z=i,this._w=r,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._w)}copy(e){return this._x=e.x,this._y=e.y,this._z=e.z,this._w=e.w,this._onChangeCallback(),this}setFromEuler(e,t=!0){let i=e._x,r=e._y,s=e._z,a=e._order,o=Math.cos,l=Math.sin,c=o(i/2),h=o(r/2),d=o(s/2),u=l(i/2),p=l(r/2),m=l(s/2);switch(a){case"XYZ":this._x=u*h*d+c*p*m,this._y=c*p*d-u*h*m,this._z=c*h*m+u*p*d,this._w=c*h*d-u*p*m;break;case"YXZ":this._x=u*h*d+c*p*m,this._y=c*p*d-u*h*m,this._z=c*h*m-u*p*d,this._w=c*h*d+u*p*m;break;case"ZXY":this._x=u*h*d-c*p*m,this._y=c*p*d+u*h*m,this._z=c*h*m+u*p*d,this._w=c*h*d-u*p*m;break;case"ZYX":this._x=u*h*d-c*p*m,this._y=c*p*d+u*h*m,this._z=c*h*m-u*p*d,this._w=c*h*d+u*p*m;break;case"YZX":this._x=u*h*d+c*p*m,this._y=c*p*d+u*h*m,this._z=c*h*m-u*p*d,this._w=c*h*d-u*p*m;break;case"XZY":this._x=u*h*d-c*p*m,this._y=c*p*d-u*h*m,this._z=c*h*m+u*p*d,this._w=c*h*d+u*p*m;break;default:console.warn("THREE.Quaternion: .setFromEuler() encountered an unknown order: "+a)}return t===!0&&this._onChangeCallback(),this}setFromAxisAngle(e,t){let i=t/2,r=Math.sin(i);return this._x=e.x*r,this._y=e.y*r,this._z=e.z*r,this._w=Math.cos(i),this._onChangeCallback(),this}setFromRotationMatrix(e){let t=e.elements,i=t[0],r=t[4],s=t[8],a=t[1],o=t[5],l=t[9],c=t[2],h=t[6],d=t[10],u=i+o+d;if(u>0){let p=.5/Math.sqrt(u+1);this._w=.25/p,this._x=(h-l)*p,this._y=(s-c)*p,this._z=(a-r)*p}else if(i>o&&i>d){let p=2*Math.sqrt(1+i-o-d);this._w=(h-l)/p,this._x=.25*p,this._y=(r+a)/p,this._z=(s+c)/p}else if(o>d){let p=2*Math.sqrt(1+o-i-d);this._w=(s-c)/p,this._x=(r+a)/p,this._y=.25*p,this._z=(l+h)/p}else{let p=2*Math.sqrt(1+d-i-o);this._w=(a-r)/p,this._x=(s+c)/p,this._y=(l+h)/p,this._z=.25*p}return this._onChangeCallback(),this}setFromUnitVectors(e,t){let i=e.dot(t)+1;return i<Number.EPSILON?(i=0,Math.abs(e.x)>Math.abs(e.z)?(this._x=-e.y,this._y=e.x,this._z=0,this._w=i):(this._x=0,this._y=-e.z,this._z=e.y,this._w=i)):(this._x=e.y*t.z-e.z*t.y,this._y=e.z*t.x-e.x*t.z,this._z=e.x*t.y-e.y*t.x,this._w=i),this.normalize()}angleTo(e){return 2*Math.acos(Math.abs(Ct(this.dot(e),-1,1)))}rotateTowards(e,t){let i=this.angleTo(e);if(i===0)return this;let r=Math.min(1,t/i);return this.slerp(e,r),this}identity(){return this.set(0,0,0,1)}invert(){return this.conjugate()}conjugate(){return this._x*=-1,this._y*=-1,this._z*=-1,this._onChangeCallback(),this}dot(e){return this._x*e._x+this._y*e._y+this._z*e._z+this._w*e._w}lengthSq(){return this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w}length(){return Math.sqrt(this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w)}normalize(){let e=this.length();return e===0?(this._x=0,this._y=0,this._z=0,this._w=1):(e=1/e,this._x=this._x*e,this._y=this._y*e,this._z=this._z*e,this._w=this._w*e),this._onChangeCallback(),this}multiply(e){return this.multiplyQuaternions(this,e)}premultiply(e){return this.multiplyQuaternions(e,this)}multiplyQuaternions(e,t){let i=e._x,r=e._y,s=e._z,a=e._w,o=t._x,l=t._y,c=t._z,h=t._w;return this._x=i*h+a*o+r*c-s*l,this._y=r*h+a*l+s*o-i*c,this._z=s*h+a*c+i*l-r*o,this._w=a*h-i*o-r*l-s*c,this._onChangeCallback(),this}slerp(e,t){if(t===0)return this;if(t===1)return this.copy(e);let i=this._x,r=this._y,s=this._z,a=this._w,o=a*e._w+i*e._x+r*e._y+s*e._z;if(o<0?(this._w=-e._w,this._x=-e._x,this._y=-e._y,this._z=-e._z,o=-o):this.copy(e),o>=1)return this._w=a,this._x=i,this._y=r,this._z=s,this;let l=1-o*o;if(l<=Number.EPSILON){let p=1-t;return this._w=p*a+t*this._w,this._x=p*i+t*this._x,this._y=p*r+t*this._y,this._z=p*s+t*this._z,this.normalize(),this}let c=Math.sqrt(l),h=Math.atan2(c,o),d=Math.sin((1-t)*h)/c,u=Math.sin(t*h)/c;return this._w=a*d+this._w*u,this._x=i*d+this._x*u,this._y=r*d+this._y*u,this._z=s*d+this._z*u,this._onChangeCallback(),this}slerpQuaternions(e,t,i){return this.copy(e).slerp(t,i)}random(){let e=2*Math.PI*Math.random(),t=2*Math.PI*Math.random(),i=Math.random(),r=Math.sqrt(1-i),s=Math.sqrt(i);return this.set(r*Math.sin(e),r*Math.cos(e),s*Math.sin(t),s*Math.cos(t))}equals(e){return e._x===this._x&&e._y===this._y&&e._z===this._z&&e._w===this._w}fromArray(e,t=0){return this._x=e[t],this._y=e[t+1],this._z=e[t+2],this._w=e[t+3],this._onChangeCallback(),this}toArray(e=[],t=0){return e[t]=this._x,e[t+1]=this._y,e[t+2]=this._z,e[t+3]=this._w,e}fromBufferAttribute(e,t){return this._x=e.getX(t),this._y=e.getY(t),this._z=e.getZ(t),this._w=e.getW(t),this._onChangeCallback(),this}toJSON(){return this.toArray()}_onChange(e){return this._onChangeCallback=e,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._w}},b=class n{constructor(e=0,t=0,i=0){n.prototype.isVector3=!0,this.x=e,this.y=t,this.z=i}set(e,t,i){return i===void 0&&(i=this.z),this.x=e,this.y=t,this.z=i,this}setScalar(e){return this.x=e,this.y=e,this.z=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setZ(e){return this.z=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;case 2:this.z=t;break;default:throw new Error("index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;case 2:return this.z;default:throw new Error("index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y,this.z)}copy(e){return this.x=e.x,this.y=e.y,this.z=e.z,this}add(e){return this.x+=e.x,this.y+=e.y,this.z+=e.z,this}addScalar(e){return this.x+=e,this.y+=e,this.z+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this.z=e.z+t.z,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this.z+=e.z*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this.z-=e.z,this}subScalar(e){return this.x-=e,this.y-=e,this.z-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this.z=e.z-t.z,this}multiply(e){return this.x*=e.x,this.y*=e.y,this.z*=e.z,this}multiplyScalar(e){return this.x*=e,this.y*=e,this.z*=e,this}multiplyVectors(e,t){return this.x=e.x*t.x,this.y=e.y*t.y,this.z=e.z*t.z,this}applyEuler(e){return this.applyQuaternion(Hu.setFromEuler(e))}applyAxisAngle(e,t){return this.applyQuaternion(Hu.setFromAxisAngle(e,t))}applyMatrix3(e){let t=this.x,i=this.y,r=this.z,s=e.elements;return this.x=s[0]*t+s[3]*i+s[6]*r,this.y=s[1]*t+s[4]*i+s[7]*r,this.z=s[2]*t+s[5]*i+s[8]*r,this}applyNormalMatrix(e){return this.applyMatrix3(e).normalize()}applyMatrix4(e){let t=this.x,i=this.y,r=this.z,s=e.elements,a=1/(s[3]*t+s[7]*i+s[11]*r+s[15]);return this.x=(s[0]*t+s[4]*i+s[8]*r+s[12])*a,this.y=(s[1]*t+s[5]*i+s[9]*r+s[13])*a,this.z=(s[2]*t+s[6]*i+s[10]*r+s[14])*a,this}applyQuaternion(e){let t=this.x,i=this.y,r=this.z,s=e.x,a=e.y,o=e.z,l=e.w,c=2*(a*r-o*i),h=2*(o*t-s*r),d=2*(s*i-a*t);return this.x=t+l*c+a*d-o*h,this.y=i+l*h+o*c-s*d,this.z=r+l*d+s*h-a*c,this}project(e){return this.applyMatrix4(e.matrixWorldInverse).applyMatrix4(e.projectionMatrix)}unproject(e){return this.applyMatrix4(e.projectionMatrixInverse).applyMatrix4(e.matrixWorld)}transformDirection(e){let t=this.x,i=this.y,r=this.z,s=e.elements;return this.x=s[0]*t+s[4]*i+s[8]*r,this.y=s[1]*t+s[5]*i+s[9]*r,this.z=s[2]*t+s[6]*i+s[10]*r,this.normalize()}divide(e){return this.x/=e.x,this.y/=e.y,this.z/=e.z,this}divideScalar(e){return this.multiplyScalar(1/e)}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this.z=Math.min(this.z,e.z),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this.z=Math.max(this.z,e.z),this}clamp(e,t){return this.x=Math.max(e.x,Math.min(t.x,this.x)),this.y=Math.max(e.y,Math.min(t.y,this.y)),this.z=Math.max(e.z,Math.min(t.z,this.z)),this}clampScalar(e,t){return this.x=Math.max(e,Math.min(t,this.x)),this.y=Math.max(e,Math.min(t,this.y)),this.z=Math.max(e,Math.min(t,this.z)),this}clampLength(e,t){let i=this.length();return this.divideScalar(i||1).multiplyScalar(Math.max(e,Math.min(t,i)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)}normalize(){return this.divideScalar(this.length()||1)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this.z+=(e.z-this.z)*t,this}lerpVectors(e,t,i){return this.x=e.x+(t.x-e.x)*i,this.y=e.y+(t.y-e.y)*i,this.z=e.z+(t.z-e.z)*i,this}cross(e){return this.crossVectors(this,e)}crossVectors(e,t){let i=e.x,r=e.y,s=e.z,a=t.x,o=t.y,l=t.z;return this.x=r*l-s*o,this.y=s*a-i*l,this.z=i*o-r*a,this}projectOnVector(e){let t=e.lengthSq();if(t===0)return this.set(0,0,0);let i=e.dot(this)/t;return this.copy(e).multiplyScalar(i)}projectOnPlane(e){return Wo.copy(this).projectOnVector(e),this.sub(Wo)}reflect(e){return this.sub(Wo.copy(e).multiplyScalar(2*this.dot(e)))}angleTo(e){let t=Math.sqrt(this.lengthSq()*e.lengthSq());if(t===0)return Math.PI/2;let i=this.dot(e)/t;return Math.acos(Ct(i,-1,1))}distanceTo(e){return Math.sqrt(this.distanceToSquared(e))}distanceToSquared(e){let t=this.x-e.x,i=this.y-e.y,r=this.z-e.z;return t*t+i*i+r*r}manhattanDistanceTo(e){return Math.abs(this.x-e.x)+Math.abs(this.y-e.y)+Math.abs(this.z-e.z)}setFromSpherical(e){return this.setFromSphericalCoords(e.radius,e.phi,e.theta)}setFromSphericalCoords(e,t,i){let r=Math.sin(t)*e;return this.x=r*Math.sin(i),this.y=Math.cos(t)*e,this.z=r*Math.cos(i),this}setFromCylindrical(e){return this.setFromCylindricalCoords(e.radius,e.theta,e.y)}setFromCylindricalCoords(e,t,i){return this.x=e*Math.sin(t),this.y=i,this.z=e*Math.cos(t),this}setFromMatrixPosition(e){let t=e.elements;return this.x=t[12],this.y=t[13],this.z=t[14],this}setFromMatrixScale(e){let t=this.setFromMatrixColumn(e,0).length(),i=this.setFromMatrixColumn(e,1).length(),r=this.setFromMatrixColumn(e,2).length();return this.x=t,this.y=i,this.z=r,this}setFromMatrixColumn(e,t){return this.fromArray(e.elements,4*t)}setFromMatrix3Column(e,t){return this.fromArray(e.elements,3*t)}setFromEuler(e){return this.x=e._x,this.y=e._y,this.z=e._z,this}setFromColor(e){return this.x=e.r,this.y=e.g,this.z=e.b,this}equals(e){return e.x===this.x&&e.y===this.y&&e.z===this.z}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this.z=e[t+2],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e[t+2]=this.z,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this.z=e.getZ(t),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this}randomDirection(){let e=Math.random()*Math.PI*2,t=2*Math.random()-1,i=Math.sqrt(1-t*t);return this.x=i*Math.cos(e),this.y=t,this.z=i*Math.sin(e),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z}},Wo=new b,Hu=new Vt,gn=class{constructor(e=new b(1/0,1/0,1/0),t=new b(-1/0,-1/0,-1/0)){this.isBox3=!0,this.min=e,this.max=t}set(e,t){return this.min.copy(e),this.max.copy(t),this}setFromArray(e){this.makeEmpty();for(let t=0,i=e.length;t<i;t+=3)this.expandByPoint(dn.fromArray(e,t));return this}setFromBufferAttribute(e){this.makeEmpty();for(let t=0,i=e.count;t<i;t++)this.expandByPoint(dn.fromBufferAttribute(e,t));return this}setFromPoints(e){this.makeEmpty();for(let t=0,i=e.length;t<i;t++)this.expandByPoint(e[t]);return this}setFromCenterAndSize(e,t){let i=dn.copy(t).multiplyScalar(.5);return this.min.copy(e).sub(i),this.max.copy(e).add(i),this}setFromObject(e,t=!1){return this.makeEmpty(),this.expandByObject(e,t)}clone(){return new this.constructor().copy(this)}copy(e){return this.min.copy(e.min),this.max.copy(e.max),this}makeEmpty(){return this.min.x=this.min.y=this.min.z=1/0,this.max.x=this.max.y=this.max.z=-1/0,this}isEmpty(){return this.max.x<this.min.x||this.max.y<this.min.y||this.max.z<this.min.z}getCenter(e){return this.isEmpty()?e.set(0,0,0):e.addVectors(this.min,this.max).multiplyScalar(.5)}getSize(e){return this.isEmpty()?e.set(0,0,0):e.subVectors(this.max,this.min)}expandByPoint(e){return this.min.min(e),this.max.max(e),this}expandByVector(e){return this.min.sub(e),this.max.add(e),this}expandByScalar(e){return this.min.addScalar(-e),this.max.addScalar(e),this}expandByObject(e,t=!1){e.updateWorldMatrix(!1,!1);let i=e.geometry;if(i!==void 0){let s=i.getAttribute("position");if(t===!0&&s!==void 0&&e.isInstancedMesh!==!0)for(let a=0,o=s.count;a<o;a++)e.isMesh===!0?e.getVertexPosition(a,dn):dn.fromBufferAttribute(s,a),dn.applyMatrix4(e.matrixWorld),this.expandByPoint(dn);else e.boundingBox!==void 0?(e.boundingBox===null&&e.computeBoundingBox(),Vs.copy(e.boundingBox)):(i.boundingBox===null&&i.computeBoundingBox(),Vs.copy(i.boundingBox)),Vs.applyMatrix4(e.matrixWorld),this.union(Vs)}let r=e.children;for(let s=0,a=r.length;s<a;s++)this.expandByObject(r[s],t);return this}containsPoint(e){return e.x>=this.min.x&&e.x<=this.max.x&&e.y>=this.min.y&&e.y<=this.max.y&&e.z>=this.min.z&&e.z<=this.max.z}containsBox(e){return this.min.x<=e.min.x&&e.max.x<=this.max.x&&this.min.y<=e.min.y&&e.max.y<=this.max.y&&this.min.z<=e.min.z&&e.max.z<=this.max.z}getParameter(e,t){return t.set((e.x-this.min.x)/(this.max.x-this.min.x),(e.y-this.min.y)/(this.max.y-this.min.y),(e.z-this.min.z)/(this.max.z-this.min.z))}intersectsBox(e){return e.max.x>=this.min.x&&e.min.x<=this.max.x&&e.max.y>=this.min.y&&e.min.y<=this.max.y&&e.max.z>=this.min.z&&e.min.z<=this.max.z}intersectsSphere(e){return this.clampPoint(e.center,dn),dn.distanceToSquared(e.center)<=e.radius*e.radius}intersectsPlane(e){let t,i;return e.normal.x>0?(t=e.normal.x*this.min.x,i=e.normal.x*this.max.x):(t=e.normal.x*this.max.x,i=e.normal.x*this.min.x),e.normal.y>0?(t+=e.normal.y*this.min.y,i+=e.normal.y*this.max.y):(t+=e.normal.y*this.max.y,i+=e.normal.y*this.min.y),e.normal.z>0?(t+=e.normal.z*this.min.z,i+=e.normal.z*this.max.z):(t+=e.normal.z*this.max.z,i+=e.normal.z*this.min.z),t<=-e.constant&&i>=-e.constant}intersectsTriangle(e){if(this.isEmpty())return!1;this.getCenter(Gr),Ws.subVectors(this.max,Gr),$i.subVectors(e.a,Gr),Ki.subVectors(e.b,Gr),Zi.subVectors(e.c,Gr),ti.subVectors(Ki,$i),ni.subVectors(Zi,Ki),_i.subVectors($i,Zi);let t=[0,-ti.z,ti.y,0,-ni.z,ni.y,0,-_i.z,_i.y,ti.z,0,-ti.x,ni.z,0,-ni.x,_i.z,0,-_i.x,-ti.y,ti.x,0,-ni.y,ni.x,0,-_i.y,_i.x,0];return!!Xo(t,$i,Ki,Zi,Ws)&&(t=[1,0,0,0,1,0,0,0,1],!!Xo(t,$i,Ki,Zi,Ws)&&(Xs.crossVectors(ti,ni),t=[Xs.x,Xs.y,Xs.z],Xo(t,$i,Ki,Zi,Ws)))}clampPoint(e,t){return t.copy(e).clamp(this.min,this.max)}distanceToPoint(e){return this.clampPoint(e,dn).distanceTo(e)}getBoundingSphere(e){return this.isEmpty()?e.makeEmpty():(this.getCenter(e.center),e.radius=.5*this.getSize(dn).length()),e}intersect(e){return this.min.max(e.min),this.max.min(e.max),this.isEmpty()&&this.makeEmpty(),this}union(e){return this.min.min(e.min),this.max.max(e.max),this}applyMatrix4(e){return this.isEmpty()||(Nn[0].set(this.min.x,this.min.y,this.min.z).applyMatrix4(e),Nn[1].set(this.min.x,this.min.y,this.max.z).applyMatrix4(e),Nn[2].set(this.min.x,this.max.y,this.min.z).applyMatrix4(e),Nn[3].set(this.min.x,this.max.y,this.max.z).applyMatrix4(e),Nn[4].set(this.max.x,this.min.y,this.min.z).applyMatrix4(e),Nn[5].set(this.max.x,this.min.y,this.max.z).applyMatrix4(e),Nn[6].set(this.max.x,this.max.y,this.min.z).applyMatrix4(e),Nn[7].set(this.max.x,this.max.y,this.max.z).applyMatrix4(e),this.setFromPoints(Nn)),this}translate(e){return this.min.add(e),this.max.add(e),this}equals(e){return e.min.equals(this.min)&&e.max.equals(this.max)}},Nn=[new b,new b,new b,new b,new b,new b,new b,new b],dn=new b,Vs=new gn,$i=new b,Ki=new b,Zi=new b,ti=new b,ni=new b,_i=new b,Gr=new b,Ws=new b,Xs=new b,Mi=new b;function Xo(n,e,t,i,r){for(let s=0,a=n.length-3;s<=a;s+=3){Mi.fromArray(n,s);let o=r.x*Math.abs(Mi.x)+r.y*Math.abs(Mi.y)+r.z*Math.abs(Mi.z),l=e.dot(Mi),c=t.dot(Mi),h=i.dot(Mi);if(Math.max(-Math.max(l,c,h),Math.min(l,c,h))>o)return!1}return!0}var Bm=new gn,Vr=new b,jo=new b,vn=class{constructor(e=new b,t=-1){this.isSphere=!0,this.center=e,this.radius=t}set(e,t){return this.center.copy(e),this.radius=t,this}setFromPoints(e,t){let i=this.center;t!==void 0?i.copy(t):Bm.setFromPoints(e).getCenter(i);let r=0;for(let s=0,a=e.length;s<a;s++)r=Math.max(r,i.distanceToSquared(e[s]));return this.radius=Math.sqrt(r),this}copy(e){return this.center.copy(e.center),this.radius=e.radius,this}isEmpty(){return this.radius<0}makeEmpty(){return this.center.set(0,0,0),this.radius=-1,this}containsPoint(e){return e.distanceToSquared(this.center)<=this.radius*this.radius}distanceToPoint(e){return e.distanceTo(this.center)-this.radius}intersectsSphere(e){let t=this.radius+e.radius;return e.center.distanceToSquared(this.center)<=t*t}intersectsBox(e){return e.intersectsSphere(this)}intersectsPlane(e){return Math.abs(e.distanceToPoint(this.center))<=this.radius}clampPoint(e,t){let i=this.center.distanceToSquared(e);return t.copy(e),i>this.radius*this.radius&&(t.sub(this.center).normalize(),t.multiplyScalar(this.radius).add(this.center)),t}getBoundingBox(e){return this.isEmpty()?(e.makeEmpty(),e):(e.set(this.center,this.center),e.expandByScalar(this.radius),e)}applyMatrix4(e){return this.center.applyMatrix4(e),this.radius=this.radius*e.getMaxScaleOnAxis(),this}translate(e){return this.center.add(e),this}expandByPoint(e){if(this.isEmpty())return this.center.copy(e),this.radius=0,this;Vr.subVectors(e,this.center);let t=Vr.lengthSq();if(t>this.radius*this.radius){let i=Math.sqrt(t),r=.5*(i-this.radius);this.center.addScaledVector(Vr,r/i),this.radius+=r}return this}union(e){return e.isEmpty()?this:this.isEmpty()?(this.copy(e),this):(this.center.equals(e.center)===!0?this.radius=Math.max(this.radius,e.radius):(jo.subVectors(e.center,this.center).setLength(e.radius),this.expandByPoint(Vr.copy(e.center).add(jo)),this.expandByPoint(Vr.copy(e.center).sub(jo))),this)}equals(e){return e.center.equals(this.center)&&e.radius===this.radius}clone(){return new this.constructor().copy(this)}},On=new b,qo=new b,js=new b,ii=new b,Yo=new b,qs=new b,$o=new b,Ii=class{constructor(e=new b,t=new b(0,0,-1)){this.origin=e,this.direction=t}set(e,t){return this.origin.copy(e),this.direction.copy(t),this}copy(e){return this.origin.copy(e.origin),this.direction.copy(e.direction),this}at(e,t){return t.copy(this.origin).addScaledVector(this.direction,e)}lookAt(e){return this.direction.copy(e).sub(this.origin).normalize(),this}recast(e){return this.origin.copy(this.at(e,On)),this}closestPointToPoint(e,t){t.subVectors(e,this.origin);let i=t.dot(this.direction);return i<0?t.copy(this.origin):t.copy(this.origin).addScaledVector(this.direction,i)}distanceToPoint(e){return Math.sqrt(this.distanceSqToPoint(e))}distanceSqToPoint(e){let t=On.subVectors(e,this.origin).dot(this.direction);return t<0?this.origin.distanceToSquared(e):(On.copy(this.origin).addScaledVector(this.direction,t),On.distanceToSquared(e))}distanceSqToSegment(e,t,i,r){qo.copy(e).add(t).multiplyScalar(.5),js.copy(t).sub(e).normalize(),ii.copy(this.origin).sub(qo);let s=.5*e.distanceTo(t),a=-this.direction.dot(js),o=ii.dot(this.direction),l=-ii.dot(js),c=ii.lengthSq(),h=Math.abs(1-a*a),d,u,p,m;if(h>0)if(d=a*l-o,u=a*o-l,m=s*h,d>=0)if(u>=-m)if(u<=m){let g=1/h;d*=g,u*=g,p=d*(d+a*u+2*o)+u*(a*d+u+2*l)+c}else u=s,d=Math.max(0,-(a*u+o)),p=-d*d+u*(u+2*l)+c;else u=-s,d=Math.max(0,-(a*u+o)),p=-d*d+u*(u+2*l)+c;else u<=-m?(d=Math.max(0,-(-a*s+o)),u=d>0?-s:Math.min(Math.max(-s,-l),s),p=-d*d+u*(u+2*l)+c):u<=m?(d=0,u=Math.min(Math.max(-s,-l),s),p=u*(u+2*l)+c):(d=Math.max(0,-(a*s+o)),u=d>0?s:Math.min(Math.max(-s,-l),s),p=-d*d+u*(u+2*l)+c);else u=a>0?-s:s,d=Math.max(0,-(a*u+o)),p=-d*d+u*(u+2*l)+c;return i&&i.copy(this.origin).addScaledVector(this.direction,d),r&&r.copy(qo).addScaledVector(js,u),p}intersectSphere(e,t){On.subVectors(e.center,this.origin);let i=On.dot(this.direction),r=On.dot(On)-i*i,s=e.radius*e.radius;if(r>s)return null;let a=Math.sqrt(s-r),o=i-a,l=i+a;return l<0?null:o<0?this.at(l,t):this.at(o,t)}intersectsSphere(e){return this.distanceSqToPoint(e.center)<=e.radius*e.radius}distanceToPlane(e){let t=e.normal.dot(this.direction);if(t===0)return e.distanceToPoint(this.origin)===0?0:null;let i=-(this.origin.dot(e.normal)+e.constant)/t;return i>=0?i:null}intersectPlane(e,t){let i=this.distanceToPlane(e);return i===null?null:this.at(i,t)}intersectsPlane(e){let t=e.distanceToPoint(this.origin);return t===0?!0:e.normal.dot(this.direction)*t<0}intersectBox(e,t){let i,r,s,a,o,l,c=1/this.direction.x,h=1/this.direction.y,d=1/this.direction.z,u=this.origin;return c>=0?(i=(e.min.x-u.x)*c,r=(e.max.x-u.x)*c):(i=(e.max.x-u.x)*c,r=(e.min.x-u.x)*c),h>=0?(s=(e.min.y-u.y)*h,a=(e.max.y-u.y)*h):(s=(e.max.y-u.y)*h,a=(e.min.y-u.y)*h),i>a||s>r?null:((s>i||isNaN(i))&&(i=s),(a<r||isNaN(r))&&(r=a),d>=0?(o=(e.min.z-u.z)*d,l=(e.max.z-u.z)*d):(o=(e.max.z-u.z)*d,l=(e.min.z-u.z)*d),i>l||o>r?null:((o>i||i!=i)&&(i=o),(l<r||r!=r)&&(r=l),r<0?null:this.at(i>=0?i:r,t)))}intersectsBox(e){return this.intersectBox(e,On)!==null}intersectTriangle(e,t,i,r,s){Yo.subVectors(t,e),qs.subVectors(i,e),$o.crossVectors(Yo,qs);let a,o=this.direction.dot($o);if(o>0){if(r)return null;a=1}else{if(!(o<0))return null;a=-1,o=-o}ii.subVectors(this.origin,e);let l=a*this.direction.dot(qs.crossVectors(ii,qs));if(l<0)return null;let c=a*this.direction.dot(Yo.cross(ii));if(c<0||l+c>o)return null;let h=-a*ii.dot($o);return h<0?null:this.at(h/o,s)}applyMatrix4(e){return this.origin.applyMatrix4(e),this.direction.transformDirection(e),this}equals(e){return e.origin.equals(this.origin)&&e.direction.equals(this.direction)}clone(){return new this.constructor().copy(this)}},Ce=class n{constructor(e,t,i,r,s,a,o,l,c,h,d,u,p,m,g,f){n.prototype.isMatrix4=!0,this.elements=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],e!==void 0&&this.set(e,t,i,r,s,a,o,l,c,h,d,u,p,m,g,f)}set(e,t,i,r,s,a,o,l,c,h,d,u,p,m,g,f){let v=this.elements;return v[0]=e,v[4]=t,v[8]=i,v[12]=r,v[1]=s,v[5]=a,v[9]=o,v[13]=l,v[2]=c,v[6]=h,v[10]=d,v[14]=u,v[3]=p,v[7]=m,v[11]=g,v[15]=f,this}identity(){return this.set(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1),this}clone(){return new n().fromArray(this.elements)}copy(e){let t=this.elements,i=e.elements;return t[0]=i[0],t[1]=i[1],t[2]=i[2],t[3]=i[3],t[4]=i[4],t[5]=i[5],t[6]=i[6],t[7]=i[7],t[8]=i[8],t[9]=i[9],t[10]=i[10],t[11]=i[11],t[12]=i[12],t[13]=i[13],t[14]=i[14],t[15]=i[15],this}copyPosition(e){let t=this.elements,i=e.elements;return t[12]=i[12],t[13]=i[13],t[14]=i[14],this}setFromMatrix3(e){let t=e.elements;return this.set(t[0],t[3],t[6],0,t[1],t[4],t[7],0,t[2],t[5],t[8],0,0,0,0,1),this}extractBasis(e,t,i){return e.setFromMatrixColumn(this,0),t.setFromMatrixColumn(this,1),i.setFromMatrixColumn(this,2),this}makeBasis(e,t,i){return this.set(e.x,t.x,i.x,0,e.y,t.y,i.y,0,e.z,t.z,i.z,0,0,0,0,1),this}extractRotation(e){let t=this.elements,i=e.elements,r=1/Ji.setFromMatrixColumn(e,0).length(),s=1/Ji.setFromMatrixColumn(e,1).length(),a=1/Ji.setFromMatrixColumn(e,2).length();return t[0]=i[0]*r,t[1]=i[1]*r,t[2]=i[2]*r,t[3]=0,t[4]=i[4]*s,t[5]=i[5]*s,t[6]=i[6]*s,t[7]=0,t[8]=i[8]*a,t[9]=i[9]*a,t[10]=i[10]*a,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,this}makeRotationFromEuler(e){let t=this.elements,i=e.x,r=e.y,s=e.z,a=Math.cos(i),o=Math.sin(i),l=Math.cos(r),c=Math.sin(r),h=Math.cos(s),d=Math.sin(s);if(e.order==="XYZ"){let u=a*h,p=a*d,m=o*h,g=o*d;t[0]=l*h,t[4]=-l*d,t[8]=c,t[1]=p+m*c,t[5]=u-g*c,t[9]=-o*l,t[2]=g-u*c,t[6]=m+p*c,t[10]=a*l}else if(e.order==="YXZ"){let u=l*h,p=l*d,m=c*h,g=c*d;t[0]=u+g*o,t[4]=m*o-p,t[8]=a*c,t[1]=a*d,t[5]=a*h,t[9]=-o,t[2]=p*o-m,t[6]=g+u*o,t[10]=a*l}else if(e.order==="ZXY"){let u=l*h,p=l*d,m=c*h,g=c*d;t[0]=u-g*o,t[4]=-a*d,t[8]=m+p*o,t[1]=p+m*o,t[5]=a*h,t[9]=g-u*o,t[2]=-a*c,t[6]=o,t[10]=a*l}else if(e.order==="ZYX"){let u=a*h,p=a*d,m=o*h,g=o*d;t[0]=l*h,t[4]=m*c-p,t[8]=u*c+g,t[1]=l*d,t[5]=g*c+u,t[9]=p*c-m,t[2]=-c,t[6]=o*l,t[10]=a*l}else if(e.order==="YZX"){let u=a*l,p=a*c,m=o*l,g=o*c;t[0]=l*h,t[4]=g-u*d,t[8]=m*d+p,t[1]=d,t[5]=a*h,t[9]=-o*h,t[2]=-c*h,t[6]=p*d+m,t[10]=u-g*d}else if(e.order==="XZY"){let u=a*l,p=a*c,m=o*l,g=o*c;t[0]=l*h,t[4]=-d,t[8]=c*h,t[1]=u*d+g,t[5]=a*h,t[9]=p*d-m,t[2]=m*d-p,t[6]=o*h,t[10]=g*d+u}return t[3]=0,t[7]=0,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,this}makeRotationFromQuaternion(e){return this.compose(km,e,Hm)}lookAt(e,t,i){let r=this.elements;return Yt.subVectors(e,t),Yt.lengthSq()===0&&(Yt.z=1),Yt.normalize(),ri.crossVectors(i,Yt),ri.lengthSq()===0&&(Math.abs(i.z)===1?Yt.x+=1e-4:Yt.z+=1e-4,Yt.normalize(),ri.crossVectors(i,Yt)),ri.normalize(),Ys.crossVectors(Yt,ri),r[0]=ri.x,r[4]=Ys.x,r[8]=Yt.x,r[1]=ri.y,r[5]=Ys.y,r[9]=Yt.y,r[2]=ri.z,r[6]=Ys.z,r[10]=Yt.z,this}multiply(e){return this.multiplyMatrices(this,e)}premultiply(e){return this.multiplyMatrices(e,this)}multiplyMatrices(e,t){let i=e.elements,r=t.elements,s=this.elements,a=i[0],o=i[4],l=i[8],c=i[12],h=i[1],d=i[5],u=i[9],p=i[13],m=i[2],g=i[6],f=i[10],v=i[14],y=i[3],x=i[7],_=i[11],M=i[15],T=r[0],C=r[4],I=r[8],D=r[12],B=r[1],O=r[5],z=r[9],X=r[13],V=r[2],Y=r[6],Z=r[10],re=r[14],ie=r[3],ge=r[7],_e=r[11],te=r[15];return s[0]=a*T+o*B+l*V+c*ie,s[4]=a*C+o*O+l*Y+c*ge,s[8]=a*I+o*z+l*Z+c*_e,s[12]=a*D+o*X+l*re+c*te,s[1]=h*T+d*B+u*V+p*ie,s[5]=h*C+d*O+u*Y+p*ge,s[9]=h*I+d*z+u*Z+p*_e,s[13]=h*D+d*X+u*re+p*te,s[2]=m*T+g*B+f*V+v*ie,s[6]=m*C+g*O+f*Y+v*ge,s[10]=m*I+g*z+f*Z+v*_e,s[14]=m*D+g*X+f*re+v*te,s[3]=y*T+x*B+_*V+M*ie,s[7]=y*C+x*O+_*Y+M*ge,s[11]=y*I+x*z+_*Z+M*_e,s[15]=y*D+x*X+_*re+M*te,this}multiplyScalar(e){let t=this.elements;return t[0]*=e,t[4]*=e,t[8]*=e,t[12]*=e,t[1]*=e,t[5]*=e,t[9]*=e,t[13]*=e,t[2]*=e,t[6]*=e,t[10]*=e,t[14]*=e,t[3]*=e,t[7]*=e,t[11]*=e,t[15]*=e,this}determinant(){let e=this.elements,t=e[0],i=e[4],r=e[8],s=e[12],a=e[1],o=e[5],l=e[9],c=e[13],h=e[2],d=e[6],u=e[10],p=e[14];return e[3]*(+s*l*d-r*c*d-s*o*u+i*c*u+r*o*p-i*l*p)+e[7]*(+t*l*p-t*c*u+s*a*u-r*a*p+r*c*h-s*l*h)+e[11]*(+t*c*d-t*o*p-s*a*d+i*a*p+s*o*h-i*c*h)+e[15]*(-r*o*h-t*l*d+t*o*u+r*a*d-i*a*u+i*l*h)}transpose(){let e=this.elements,t;return t=e[1],e[1]=e[4],e[4]=t,t=e[2],e[2]=e[8],e[8]=t,t=e[6],e[6]=e[9],e[9]=t,t=e[3],e[3]=e[12],e[12]=t,t=e[7],e[7]=e[13],e[13]=t,t=e[11],e[11]=e[14],e[14]=t,this}setPosition(e,t,i){let r=this.elements;return e.isVector3?(r[12]=e.x,r[13]=e.y,r[14]=e.z):(r[12]=e,r[13]=t,r[14]=i),this}invert(){let e=this.elements,t=e[0],i=e[1],r=e[2],s=e[3],a=e[4],o=e[5],l=e[6],c=e[7],h=e[8],d=e[9],u=e[10],p=e[11],m=e[12],g=e[13],f=e[14],v=e[15],y=d*f*c-g*u*c+g*l*p-o*f*p-d*l*v+o*u*v,x=m*u*c-h*f*c-m*l*p+a*f*p+h*l*v-a*u*v,_=h*g*c-m*d*c+m*o*p-a*g*p-h*o*v+a*d*v,M=m*d*l-h*g*l-m*o*u+a*g*u+h*o*f-a*d*f,T=t*y+i*x+r*_+s*M;if(T===0)return this.set(0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0);let C=1/T;return e[0]=y*C,e[1]=(g*u*s-d*f*s-g*r*p+i*f*p+d*r*v-i*u*v)*C,e[2]=(o*f*s-g*l*s+g*r*c-i*f*c-o*r*v+i*l*v)*C,e[3]=(d*l*s-o*u*s-d*r*c+i*u*c+o*r*p-i*l*p)*C,e[4]=x*C,e[5]=(h*f*s-m*u*s+m*r*p-t*f*p-h*r*v+t*u*v)*C,e[6]=(m*l*s-a*f*s-m*r*c+t*f*c+a*r*v-t*l*v)*C,e[7]=(a*u*s-h*l*s+h*r*c-t*u*c-a*r*p+t*l*p)*C,e[8]=_*C,e[9]=(m*d*s-h*g*s-m*i*p+t*g*p+h*i*v-t*d*v)*C,e[10]=(a*g*s-m*o*s+m*i*c-t*g*c-a*i*v+t*o*v)*C,e[11]=(h*o*s-a*d*s-h*i*c+t*d*c+a*i*p-t*o*p)*C,e[12]=M*C,e[13]=(h*g*r-m*d*r+m*i*u-t*g*u-h*i*f+t*d*f)*C,e[14]=(m*o*r-a*g*r-m*i*l+t*g*l+a*i*f-t*o*f)*C,e[15]=(a*d*r-h*o*r+h*i*l-t*d*l-a*i*u+t*o*u)*C,this}scale(e){let t=this.elements,i=e.x,r=e.y,s=e.z;return t[0]*=i,t[4]*=r,t[8]*=s,t[1]*=i,t[5]*=r,t[9]*=s,t[2]*=i,t[6]*=r,t[10]*=s,t[3]*=i,t[7]*=r,t[11]*=s,this}getMaxScaleOnAxis(){let e=this.elements,t=e[0]*e[0]+e[1]*e[1]+e[2]*e[2],i=e[4]*e[4]+e[5]*e[5]+e[6]*e[6],r=e[8]*e[8]+e[9]*e[9]+e[10]*e[10];return Math.sqrt(Math.max(t,i,r))}makeTranslation(e,t,i){return e.isVector3?this.set(1,0,0,e.x,0,1,0,e.y,0,0,1,e.z,0,0,0,1):this.set(1,0,0,e,0,1,0,t,0,0,1,i,0,0,0,1),this}makeRotationX(e){let t=Math.cos(e),i=Math.sin(e);return this.set(1,0,0,0,0,t,-i,0,0,i,t,0,0,0,0,1),this}makeRotationY(e){let t=Math.cos(e),i=Math.sin(e);return this.set(t,0,i,0,0,1,0,0,-i,0,t,0,0,0,0,1),this}makeRotationZ(e){let t=Math.cos(e),i=Math.sin(e);return this.set(t,-i,0,0,i,t,0,0,0,0,1,0,0,0,0,1),this}makeRotationAxis(e,t){let i=Math.cos(t),r=Math.sin(t),s=1-i,a=e.x,o=e.y,l=e.z,c=s*a,h=s*o;return this.set(c*a+i,c*o-r*l,c*l+r*o,0,c*o+r*l,h*o+i,h*l-r*a,0,c*l-r*o,h*l+r*a,s*l*l+i,0,0,0,0,1),this}makeScale(e,t,i){return this.set(e,0,0,0,0,t,0,0,0,0,i,0,0,0,0,1),this}makeShear(e,t,i,r,s,a){return this.set(1,i,s,0,e,1,a,0,t,r,1,0,0,0,0,1),this}compose(e,t,i){let r=this.elements,s=t._x,a=t._y,o=t._z,l=t._w,c=s+s,h=a+a,d=o+o,u=s*c,p=s*h,m=s*d,g=a*h,f=a*d,v=o*d,y=l*c,x=l*h,_=l*d,M=i.x,T=i.y,C=i.z;return r[0]=(1-(g+v))*M,r[1]=(p+_)*M,r[2]=(m-x)*M,r[3]=0,r[4]=(p-_)*T,r[5]=(1-(u+v))*T,r[6]=(f+y)*T,r[7]=0,r[8]=(m+x)*C,r[9]=(f-y)*C,r[10]=(1-(u+g))*C,r[11]=0,r[12]=e.x,r[13]=e.y,r[14]=e.z,r[15]=1,this}decompose(e,t,i){let r=this.elements,s=Ji.set(r[0],r[1],r[2]).length(),a=Ji.set(r[4],r[5],r[6]).length(),o=Ji.set(r[8],r[9],r[10]).length();this.determinant()<0&&(s=-s),e.x=r[12],e.y=r[13],e.z=r[14],pn.copy(this);let l=1/s,c=1/a,h=1/o;return pn.elements[0]*=l,pn.elements[1]*=l,pn.elements[2]*=l,pn.elements[4]*=c,pn.elements[5]*=c,pn.elements[6]*=c,pn.elements[8]*=h,pn.elements[9]*=h,pn.elements[10]*=h,t.setFromRotationMatrix(pn),i.x=s,i.y=a,i.z=o,this}makePerspective(e,t,i,r,s,a,o=2e3){let l=this.elements,c=2*s/(t-e),h=2*s/(i-r),d=(t+e)/(t-e),u=(i+r)/(i-r),p,m;if(o===_r)p=-(a+s)/(a-s),m=-2*a*s/(a-s);else{if(o!==Ca)throw new Error("THREE.Matrix4.makePerspective(): Invalid coordinate system: "+o);p=-a/(a-s),m=-a*s/(a-s)}return l[0]=c,l[4]=0,l[8]=d,l[12]=0,l[1]=0,l[5]=h,l[9]=u,l[13]=0,l[2]=0,l[6]=0,l[10]=p,l[14]=m,l[3]=0,l[7]=0,l[11]=-1,l[15]=0,this}makeOrthographic(e,t,i,r,s,a,o=2e3){let l=this.elements,c=1/(t-e),h=1/(i-r),d=1/(a-s),u=(t+e)*c,p=(i+r)*h,m,g;if(o===_r)m=(a+s)*d,g=-2*d;else{if(o!==Ca)throw new Error("THREE.Matrix4.makeOrthographic(): Invalid coordinate system: "+o);m=s*d,g=-1*d}return l[0]=2*c,l[4]=0,l[8]=0,l[12]=-u,l[1]=0,l[5]=2*h,l[9]=0,l[13]=-p,l[2]=0,l[6]=0,l[10]=g,l[14]=-m,l[3]=0,l[7]=0,l[11]=0,l[15]=1,this}equals(e){let t=this.elements,i=e.elements;for(let r=0;r<16;r++)if(t[r]!==i[r])return!1;return!0}fromArray(e,t=0){for(let i=0;i<16;i++)this.elements[i]=e[i+t];return this}toArray(e=[],t=0){let i=this.elements;return e[t]=i[0],e[t+1]=i[1],e[t+2]=i[2],e[t+3]=i[3],e[t+4]=i[4],e[t+5]=i[5],e[t+6]=i[6],e[t+7]=i[7],e[t+8]=i[8],e[t+9]=i[9],e[t+10]=i[10],e[t+11]=i[11],e[t+12]=i[12],e[t+13]=i[13],e[t+14]=i[14],e[t+15]=i[15],e}},Ji=new b,pn=new Ce,km=new b(0,0,0),Hm=new b(1,1,1),ri=new b,Ys=new b,Yt=new b,Gu=new Ce,Vu=new Vt,yn=class n{constructor(e=0,t=0,i=0,r=n.DEFAULT_ORDER){this.isEuler=!0,this._x=e,this._y=t,this._z=i,this._order=r}get x(){return this._x}set x(e){this._x=e,this._onChangeCallback()}get y(){return this._y}set y(e){this._y=e,this._onChangeCallback()}get z(){return this._z}set z(e){this._z=e,this._onChangeCallback()}get order(){return this._order}set order(e){this._order=e,this._onChangeCallback()}set(e,t,i,r=this._order){return this._x=e,this._y=t,this._z=i,this._order=r,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._order)}copy(e){return this._x=e._x,this._y=e._y,this._z=e._z,this._order=e._order,this._onChangeCallback(),this}setFromRotationMatrix(e,t=this._order,i=!0){let r=e.elements,s=r[0],a=r[4],o=r[8],l=r[1],c=r[5],h=r[9],d=r[2],u=r[6],p=r[10];switch(t){case"XYZ":this._y=Math.asin(Ct(o,-1,1)),Math.abs(o)<.9999999?(this._x=Math.atan2(-h,p),this._z=Math.atan2(-a,s)):(this._x=Math.atan2(u,c),this._z=0);break;case"YXZ":this._x=Math.asin(-Ct(h,-1,1)),Math.abs(h)<.9999999?(this._y=Math.atan2(o,p),this._z=Math.atan2(l,c)):(this._y=Math.atan2(-d,s),this._z=0);break;case"ZXY":this._x=Math.asin(Ct(u,-1,1)),Math.abs(u)<.9999999?(this._y=Math.atan2(-d,p),this._z=Math.atan2(-a,c)):(this._y=0,this._z=Math.atan2(l,s));break;case"ZYX":this._y=Math.asin(-Ct(d,-1,1)),Math.abs(d)<.9999999?(this._x=Math.atan2(u,p),this._z=Math.atan2(l,s)):(this._x=0,this._z=Math.atan2(-a,c));break;case"YZX":this._z=Math.asin(Ct(l,-1,1)),Math.abs(l)<.9999999?(this._x=Math.atan2(-h,c),this._y=Math.atan2(-d,s)):(this._x=0,this._y=Math.atan2(o,p));break;case"XZY":this._z=Math.asin(-Ct(a,-1,1)),Math.abs(a)<.9999999?(this._x=Math.atan2(u,c),this._y=Math.atan2(o,s)):(this._x=Math.atan2(-h,p),this._y=0);break;default:console.warn("THREE.Euler: .setFromRotationMatrix() encountered an unknown order: "+t)}return this._order=t,i===!0&&this._onChangeCallback(),this}setFromQuaternion(e,t,i){return Gu.makeRotationFromQuaternion(e),this.setFromRotationMatrix(Gu,t,i)}setFromVector3(e,t=this._order){return this.set(e.x,e.y,e.z,t)}reorder(e){return Vu.setFromEuler(this),this.setFromQuaternion(Vu,e)}equals(e){return e._x===this._x&&e._y===this._y&&e._z===this._z&&e._order===this._order}fromArray(e){return this._x=e[0],this._y=e[1],this._z=e[2],e[3]!==void 0&&(this._order=e[3]),this._onChangeCallback(),this}toArray(e=[],t=0){return e[t]=this._x,e[t+1]=this._y,e[t+2]=this._z,e[t+3]=this._order,e}_onChange(e){return this._onChangeCallback=e,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._order}};yn.DEFAULT_ORDER="XYZ";var os=class{constructor(){this.mask=1}set(e){this.mask=1<<e>>>0}enable(e){this.mask|=1<<e}enableAll(){this.mask=-1}toggle(e){this.mask^=1<<e}disable(e){this.mask&=~(1<<e)}disableAll(){this.mask=0}test(e){return!!(this.mask&e.mask)}isEnabled(e){return!!(this.mask&1<<e)}},Gm=0,Wu=new b,Qi=new Vt,zn=new Ce,$s=new b,Wr=new b,Vm=new b,Wm=new Vt,Xu=new b(1,0,0),ju=new b(0,1,0),qu=new b(0,0,1),Yu={type:"added"},Xm={type:"removed"},er={type:"childadded",child:null},Ko={type:"childremoved",child:null},Pt=class n extends ci{constructor(){super(),this.isObject3D=!0,Object.defineProperty(this,"id",{value:Gm++}),this.uuid=Vn(),this.name="",this.type="Object3D",this.parent=null,this.children=[],this.up=n.DEFAULT_UP.clone();let e=new b,t=new yn,i=new Vt,r=new b(1,1,1);t._onChange((function(){i.setFromEuler(t,!1)})),i._onChange((function(){t.setFromQuaternion(i,void 0,!1)})),Object.defineProperties(this,{position:{configurable:!0,enumerable:!0,value:e},rotation:{configurable:!0,enumerable:!0,value:t},quaternion:{configurable:!0,enumerable:!0,value:i},scale:{configurable:!0,enumerable:!0,value:r},modelViewMatrix:{value:new Ce},normalMatrix:{value:new Ie}}),this.matrix=new Ce,this.matrixWorld=new Ce,this.matrixAutoUpdate=n.DEFAULT_MATRIX_AUTO_UPDATE,this.matrixWorldAutoUpdate=n.DEFAULT_MATRIX_WORLD_AUTO_UPDATE,this.matrixWorldNeedsUpdate=!1,this.layers=new os,this.visible=!0,this.castShadow=!1,this.receiveShadow=!1,this.frustumCulled=!0,this.renderOrder=0,this.animations=[],this.userData={}}onBeforeShadow(){}onAfterShadow(){}onBeforeRender(){}onAfterRender(){}applyMatrix4(e){this.matrixAutoUpdate&&this.updateMatrix(),this.matrix.premultiply(e),this.matrix.decompose(this.position,this.quaternion,this.scale)}applyQuaternion(e){return this.quaternion.premultiply(e),this}setRotationFromAxisAngle(e,t){this.quaternion.setFromAxisAngle(e,t)}setRotationFromEuler(e){this.quaternion.setFromEuler(e,!0)}setRotationFromMatrix(e){this.quaternion.setFromRotationMatrix(e)}setRotationFromQuaternion(e){this.quaternion.copy(e)}rotateOnAxis(e,t){return Qi.setFromAxisAngle(e,t),this.quaternion.multiply(Qi),this}rotateOnWorldAxis(e,t){return Qi.setFromAxisAngle(e,t),this.quaternion.premultiply(Qi),this}rotateX(e){return this.rotateOnAxis(Xu,e)}rotateY(e){return this.rotateOnAxis(ju,e)}rotateZ(e){return this.rotateOnAxis(qu,e)}translateOnAxis(e,t){return Wu.copy(e).applyQuaternion(this.quaternion),this.position.add(Wu.multiplyScalar(t)),this}translateX(e){return this.translateOnAxis(Xu,e)}translateY(e){return this.translateOnAxis(ju,e)}translateZ(e){return this.translateOnAxis(qu,e)}localToWorld(e){return this.updateWorldMatrix(!0,!1),e.applyMatrix4(this.matrixWorld)}worldToLocal(e){return this.updateWorldMatrix(!0,!1),e.applyMatrix4(zn.copy(this.matrixWorld).invert())}lookAt(e,t,i){e.isVector3?$s.copy(e):$s.set(e,t,i);let r=this.parent;this.updateWorldMatrix(!0,!1),Wr.setFromMatrixPosition(this.matrixWorld),this.isCamera||this.isLight?zn.lookAt(Wr,$s,this.up):zn.lookAt($s,Wr,this.up),this.quaternion.setFromRotationMatrix(zn),r&&(zn.extractRotation(r.matrixWorld),Qi.setFromRotationMatrix(zn),this.quaternion.premultiply(Qi.invert()))}add(e){if(arguments.length>1){for(let t=0;t<arguments.length;t++)this.add(arguments[t]);return this}return e===this?(console.error("THREE.Object3D.add: object can't be added as a child of itself.",e),this):(e&&e.isObject3D?(e.removeFromParent(),e.parent=this,this.children.push(e),e.dispatchEvent(Yu),er.child=e,this.dispatchEvent(er),er.child=null):console.error("THREE.Object3D.add: object not an instance of THREE.Object3D.",e),this)}remove(e){if(arguments.length>1){for(let i=0;i<arguments.length;i++)this.remove(arguments[i]);return this}let t=this.children.indexOf(e);return t!==-1&&(e.parent=null,this.children.splice(t,1),e.dispatchEvent(Xm),Ko.child=e,this.dispatchEvent(Ko),Ko.child=null),this}removeFromParent(){let e=this.parent;return e!==null&&e.remove(this),this}clear(){return this.remove(...this.children)}attach(e){return this.updateWorldMatrix(!0,!1),zn.copy(this.matrixWorld).invert(),e.parent!==null&&(e.parent.updateWorldMatrix(!0,!1),zn.multiply(e.parent.matrixWorld)),e.applyMatrix4(zn),e.removeFromParent(),e.parent=this,this.children.push(e),e.updateWorldMatrix(!1,!0),e.dispatchEvent(Yu),er.child=e,this.dispatchEvent(er),er.child=null,this}getObjectById(e){return this.getObjectByProperty("id",e)}getObjectByName(e){return this.getObjectByProperty("name",e)}getObjectByProperty(e,t){if(this[e]===t)return this;for(let i=0,r=this.children.length;i<r;i++){let s=this.children[i].getObjectByProperty(e,t);if(s!==void 0)return s}}getObjectsByProperty(e,t,i=[]){this[e]===t&&i.push(this);let r=this.children;for(let s=0,a=r.length;s<a;s++)r[s].getObjectsByProperty(e,t,i);return i}getWorldPosition(e){return this.updateWorldMatrix(!0,!1),e.setFromMatrixPosition(this.matrixWorld)}getWorldQuaternion(e){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(Wr,e,Vm),e}getWorldScale(e){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(Wr,Wm,e),e}getWorldDirection(e){this.updateWorldMatrix(!0,!1);let t=this.matrixWorld.elements;return e.set(t[8],t[9],t[10]).normalize()}raycast(){}traverse(e){e(this);let t=this.children;for(let i=0,r=t.length;i<r;i++)t[i].traverse(e)}traverseVisible(e){if(this.visible===!1)return;e(this);let t=this.children;for(let i=0,r=t.length;i<r;i++)t[i].traverseVisible(e)}traverseAncestors(e){let t=this.parent;t!==null&&(e(t),t.traverseAncestors(e))}updateMatrix(){this.matrix.compose(this.position,this.quaternion,this.scale),this.matrixWorldNeedsUpdate=!0}updateMatrixWorld(e){this.matrixAutoUpdate&&this.updateMatrix(),(this.matrixWorldNeedsUpdate||e)&&(this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),this.matrixWorldNeedsUpdate=!1,e=!0);let t=this.children;for(let i=0,r=t.length;i<r;i++)t[i].updateMatrixWorld(e)}updateWorldMatrix(e,t){let i=this.parent;if(e===!0&&i!==null&&i.updateWorldMatrix(!0,!1),this.matrixAutoUpdate&&this.updateMatrix(),this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),t===!0){let r=this.children;for(let s=0,a=r.length;s<a;s++)r[s].updateWorldMatrix(!1,!0)}}toJSON(e){let t=e===void 0||typeof e=="string",i={};t&&(e={geometries:{},materials:{},textures:{},images:{},shapes:{},skeletons:{},animations:{},nodes:{}},i.metadata={version:4.6,type:"Object",generator:"Object3D.toJSON"});let r={};function s(o,l){return o[l.uuid]===void 0&&(o[l.uuid]=l.toJSON(e)),l.uuid}if(r.uuid=this.uuid,r.type=this.type,this.name!==""&&(r.name=this.name),this.castShadow===!0&&(r.castShadow=!0),this.receiveShadow===!0&&(r.receiveShadow=!0),this.visible===!1&&(r.visible=!1),this.frustumCulled===!1&&(r.frustumCulled=!1),this.renderOrder!==0&&(r.renderOrder=this.renderOrder),Object.keys(this.userData).length>0&&(r.userData=this.userData),r.layers=this.layers.mask,r.matrix=this.matrix.toArray(),r.up=this.up.toArray(),this.matrixAutoUpdate===!1&&(r.matrixAutoUpdate=!1),this.isInstancedMesh&&(r.type="InstancedMesh",r.count=this.count,r.instanceMatrix=this.instanceMatrix.toJSON(),this.instanceColor!==null&&(r.instanceColor=this.instanceColor.toJSON())),this.isBatchedMesh&&(r.type="BatchedMesh",r.perObjectFrustumCulled=this.perObjectFrustumCulled,r.sortObjects=this.sortObjects,r.drawRanges=this._drawRanges,r.reservedRanges=this._reservedRanges,r.visibility=this._visibility,r.active=this._active,r.bounds=this._bounds.map((o=>({boxInitialized:o.boxInitialized,boxMin:o.box.min.toArray(),boxMax:o.box.max.toArray(),sphereInitialized:o.sphereInitialized,sphereRadius:o.sphere.radius,sphereCenter:o.sphere.center.toArray()}))),r.maxInstanceCount=this._maxInstanceCount,r.maxVertexCount=this._maxVertexCount,r.maxIndexCount=this._maxIndexCount,r.geometryInitialized=this._geometryInitialized,r.geometryCount=this._geometryCount,r.matricesTexture=this._matricesTexture.toJSON(e),this._colorsTexture!==null&&(r.colorsTexture=this._colorsTexture.toJSON(e)),this.boundingSphere!==null&&(r.boundingSphere={center:r.boundingSphere.center.toArray(),radius:r.boundingSphere.radius}),this.boundingBox!==null&&(r.boundingBox={min:r.boundingBox.min.toArray(),max:r.boundingBox.max.toArray()})),this.isScene)this.background&&(this.background.isColor?r.background=this.background.toJSON():this.background.isTexture&&(r.background=this.background.toJSON(e).uuid)),this.environment&&this.environment.isTexture&&this.environment.isRenderTargetTexture!==!0&&(r.environment=this.environment.toJSON(e).uuid);else if(this.isMesh||this.isLine||this.isPoints){r.geometry=s(e.geometries,this.geometry);let o=this.geometry.parameters;if(o!==void 0&&o.shapes!==void 0){let l=o.shapes;if(Array.isArray(l))for(let c=0,h=l.length;c<h;c++){let d=l[c];s(e.shapes,d)}else s(e.shapes,l)}}if(this.isSkinnedMesh&&(r.bindMode=this.bindMode,r.bindMatrix=this.bindMatrix.toArray(),this.skeleton!==void 0&&(s(e.skeletons,this.skeleton),r.skeleton=this.skeleton.uuid)),this.material!==void 0)if(Array.isArray(this.material)){let o=[];for(let l=0,c=this.material.length;l<c;l++)o.push(s(e.materials,this.material[l]));r.material=o}else r.material=s(e.materials,this.material);if(this.children.length>0){r.children=[];for(let o=0;o<this.children.length;o++)r.children.push(this.children[o].toJSON(e).object)}if(this.animations.length>0){r.animations=[];for(let o=0;o<this.animations.length;o++){let l=this.animations[o];r.animations.push(s(e.animations,l))}}if(t){let o=a(e.geometries),l=a(e.materials),c=a(e.textures),h=a(e.images),d=a(e.shapes),u=a(e.skeletons),p=a(e.animations),m=a(e.nodes);o.length>0&&(i.geometries=o),l.length>0&&(i.materials=l),c.length>0&&(i.textures=c),h.length>0&&(i.images=h),d.length>0&&(i.shapes=d),u.length>0&&(i.skeletons=u),p.length>0&&(i.animations=p),m.length>0&&(i.nodes=m)}return i.object=r,i;function a(o){let l=[];for(let c in o){let h=o[c];delete h.metadata,l.push(h)}return l}}clone(e){return new this.constructor().copy(this,e)}copy(e,t=!0){if(this.name=e.name,this.up.copy(e.up),this.position.copy(e.position),this.rotation.order=e.rotation.order,this.quaternion.copy(e.quaternion),this.scale.copy(e.scale),this.matrix.copy(e.matrix),this.matrixWorld.copy(e.matrixWorld),this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrixWorldAutoUpdate=e.matrixWorldAutoUpdate,this.matrixWorldNeedsUpdate=e.matrixWorldNeedsUpdate,this.layers.mask=e.layers.mask,this.visible=e.visible,this.castShadow=e.castShadow,this.receiveShadow=e.receiveShadow,this.frustumCulled=e.frustumCulled,this.renderOrder=e.renderOrder,this.animations=e.animations.slice(),this.userData=JSON.parse(JSON.stringify(e.userData)),t===!0)for(let i=0;i<e.children.length;i++){let r=e.children[i];this.add(r.clone())}return this}};Pt.DEFAULT_UP=new b(0,1,0),Pt.DEFAULT_MATRIX_AUTO_UPDATE=!0,Pt.DEFAULT_MATRIX_WORLD_AUTO_UPDATE=!0;var fn=new b,Fn=new b,Zo=new b,Bn=new b,tr=new b,nr=new b,$u=new b,Jo=new b,Qo=new b,el=new b,tl=new Ye,nl=new Ye,il=new Ye,Hn=class n{constructor(e=new b,t=new b,i=new b){this.a=e,this.b=t,this.c=i}static getNormal(e,t,i,r){r.subVectors(i,t),fn.subVectors(e,t),r.cross(fn);let s=r.lengthSq();return s>0?r.multiplyScalar(1/Math.sqrt(s)):r.set(0,0,0)}static getBarycoord(e,t,i,r,s){fn.subVectors(r,t),Fn.subVectors(i,t),Zo.subVectors(e,t);let a=fn.dot(fn),o=fn.dot(Fn),l=fn.dot(Zo),c=Fn.dot(Fn),h=Fn.dot(Zo),d=a*c-o*o;if(d===0)return s.set(0,0,0),null;let u=1/d,p=(c*l-o*h)*u,m=(a*h-o*l)*u;return s.set(1-p-m,m,p)}static containsPoint(e,t,i,r){return this.getBarycoord(e,t,i,r,Bn)!==null&&Bn.x>=0&&Bn.y>=0&&Bn.x+Bn.y<=1}static getInterpolation(e,t,i,r,s,a,o,l){return this.getBarycoord(e,t,i,r,Bn)===null?(l.x=0,l.y=0,"z"in l&&(l.z=0),"w"in l&&(l.w=0),null):(l.setScalar(0),l.addScaledVector(s,Bn.x),l.addScaledVector(a,Bn.y),l.addScaledVector(o,Bn.z),l)}static getInterpolatedAttribute(e,t,i,r,s,a){return tl.setScalar(0),nl.setScalar(0),il.setScalar(0),tl.fromBufferAttribute(e,t),nl.fromBufferAttribute(e,i),il.fromBufferAttribute(e,r),a.setScalar(0),a.addScaledVector(tl,s.x),a.addScaledVector(nl,s.y),a.addScaledVector(il,s.z),a}static isFrontFacing(e,t,i,r){return fn.subVectors(i,t),Fn.subVectors(e,t),fn.cross(Fn).dot(r)<0}set(e,t,i){return this.a.copy(e),this.b.copy(t),this.c.copy(i),this}setFromPointsAndIndices(e,t,i,r){return this.a.copy(e[t]),this.b.copy(e[i]),this.c.copy(e[r]),this}setFromAttributeAndIndices(e,t,i,r){return this.a.fromBufferAttribute(e,t),this.b.fromBufferAttribute(e,i),this.c.fromBufferAttribute(e,r),this}clone(){return new this.constructor().copy(this)}copy(e){return this.a.copy(e.a),this.b.copy(e.b),this.c.copy(e.c),this}getArea(){return fn.subVectors(this.c,this.b),Fn.subVectors(this.a,this.b),.5*fn.cross(Fn).length()}getMidpoint(e){return e.addVectors(this.a,this.b).add(this.c).multiplyScalar(1/3)}getNormal(e){return n.getNormal(this.a,this.b,this.c,e)}getPlane(e){return e.setFromCoplanarPoints(this.a,this.b,this.c)}getBarycoord(e,t){return n.getBarycoord(e,this.a,this.b,this.c,t)}getInterpolation(e,t,i,r,s){return n.getInterpolation(e,this.a,this.b,this.c,t,i,r,s)}containsPoint(e){return n.containsPoint(e,this.a,this.b,this.c)}isFrontFacing(e){return n.isFrontFacing(this.a,this.b,this.c,e)}intersectsBox(e){return e.intersectsTriangle(this)}closestPointToPoint(e,t){let i=this.a,r=this.b,s=this.c,a,o;tr.subVectors(r,i),nr.subVectors(s,i),Jo.subVectors(e,i);let l=tr.dot(Jo),c=nr.dot(Jo);if(l<=0&&c<=0)return t.copy(i);Qo.subVectors(e,r);let h=tr.dot(Qo),d=nr.dot(Qo);if(h>=0&&d<=h)return t.copy(r);let u=l*d-h*c;if(u<=0&&l>=0&&h<=0)return a=l/(l-h),t.copy(i).addScaledVector(tr,a);el.subVectors(e,s);let p=tr.dot(el),m=nr.dot(el);if(m>=0&&p<=m)return t.copy(s);let g=p*c-l*m;if(g<=0&&c>=0&&m<=0)return o=c/(c-m),t.copy(i).addScaledVector(nr,o);let f=h*m-p*d;if(f<=0&&d-h>=0&&p-m>=0)return $u.subVectors(s,r),o=(d-h)/(d-h+(p-m)),t.copy(r).addScaledVector($u,o);let v=1/(f+g+u);return a=g*v,o=u*v,t.copy(i).addScaledVector(tr,a).addScaledVector(nr,o)}equals(e){return e.a.equals(this.a)&&e.b.equals(this.b)&&e.c.equals(this.c)}},np={aliceblue:15792383,antiquewhite:16444375,aqua:65535,aquamarine:8388564,azure:15794175,beige:16119260,bisque:16770244,black:0,blanchedalmond:16772045,blue:255,blueviolet:9055202,brown:10824234,burlywood:14596231,cadetblue:6266528,chartreuse:8388352,chocolate:13789470,coral:16744272,cornflowerblue:6591981,cornsilk:16775388,crimson:14423100,cyan:65535,darkblue:139,darkcyan:35723,darkgoldenrod:12092939,darkgray:11119017,darkgreen:25600,darkgrey:11119017,darkkhaki:12433259,darkmagenta:9109643,darkolivegreen:5597999,darkorange:16747520,darkorchid:10040012,darkred:9109504,darksalmon:15308410,darkseagreen:9419919,darkslateblue:4734347,darkslategray:3100495,darkslategrey:3100495,darkturquoise:52945,darkviolet:9699539,deeppink:16716947,deepskyblue:49151,dimgray:6908265,dimgrey:6908265,dodgerblue:2003199,firebrick:11674146,floralwhite:16775920,forestgreen:2263842,fuchsia:16711935,gainsboro:14474460,ghostwhite:16316671,gold:16766720,goldenrod:14329120,gray:8421504,green:32768,greenyellow:11403055,grey:8421504,honeydew:15794160,hotpink:16738740,indianred:13458524,indigo:4915330,ivory:16777200,khaki:15787660,lavender:15132410,lavenderblush:16773365,lawngreen:8190976,lemonchiffon:16775885,lightblue:11393254,lightcoral:15761536,lightcyan:14745599,lightgoldenrodyellow:16448210,lightgray:13882323,lightgreen:9498256,lightgrey:13882323,lightpink:16758465,lightsalmon:16752762,lightseagreen:2142890,lightskyblue:8900346,lightslategray:7833753,lightslategrey:7833753,lightsteelblue:11584734,lightyellow:16777184,lime:65280,limegreen:3329330,linen:16445670,magenta:16711935,maroon:8388608,mediumaquamarine:6737322,mediumblue:205,mediumorchid:12211667,mediumpurple:9662683,mediumseagreen:3978097,mediumslateblue:8087790,mediumspringgreen:64154,mediumturquoise:4772300,mediumvioletred:13047173,midnightblue:1644912,mintcream:16121850,mistyrose:16770273,moccasin:16770229,navajowhite:16768685,navy:128,oldlace:16643558,olive:8421376,olivedrab:7048739,orange:16753920,orangered:16729344,orchid:14315734,palegoldenrod:15657130,palegreen:10025880,paleturquoise:11529966,palevioletred:14381203,papayawhip:16773077,peachpuff:16767673,peru:13468991,pink:16761035,plum:14524637,powderblue:11591910,purple:8388736,rebeccapurple:6697881,red:16711680,rosybrown:12357519,royalblue:4286945,saddlebrown:9127187,salmon:16416882,sandybrown:16032864,seagreen:3050327,seashell:16774638,sienna:10506797,silver:12632256,skyblue:8900331,slateblue:6970061,slategray:7372944,slategrey:7372944,snow:16775930,springgreen:65407,steelblue:4620980,tan:13808780,teal:32896,thistle:14204888,tomato:16737095,turquoise:4251856,violet:15631086,wheat:16113331,white:16777215,whitesmoke:16119285,yellow:16776960,yellowgreen:10145074},si={h:0,s:0,l:0},Ks={h:0,s:0,l:0};function rl(n,e,t){return t<0&&(t+=1),t>1&&(t-=1),t<1/6?n+6*(e-n)*t:t<.5?e:t<2/3?n+6*(e-n)*(2/3-t):n}var Me=class{constructor(e,t,i){return this.isColor=!0,this.r=1,this.g=1,this.b=1,this.set(e,t,i)}set(e,t,i){if(t===void 0&&i===void 0){let r=e;r&&r.isColor?this.copy(r):typeof r=="number"?this.setHex(r):typeof r=="string"&&this.setStyle(r)}else this.setRGB(e,t,i);return this}setScalar(e){return this.r=e,this.g=e,this.b=e,this}setHex(e,t=qe){return e=Math.floor(e),this.r=(e>>16&255)/255,this.g=(e>>8&255)/255,this.b=(255&e)/255,Xe.toWorkingColorSpace(this,t),this}setRGB(e,t,i,r=Xe.workingColorSpace){return this.r=e,this.g=t,this.b=i,Xe.toWorkingColorSpace(this,r),this}setHSL(e,t,i,r=Xe.workingColorSpace){if(e=Nm(e,1),t=Ct(t,0,1),i=Ct(i,0,1),t===0)this.r=this.g=this.b=i;else{let s=i<=.5?i*(1+t):i+t-i*t,a=2*i-s;this.r=rl(a,s,e+1/3),this.g=rl(a,s,e),this.b=rl(a,s,e-1/3)}return Xe.toWorkingColorSpace(this,r),this}setStyle(e,t=qe){function i(s){s!==void 0&&parseFloat(s)<1&&console.warn("THREE.Color: Alpha component of "+e+" will be ignored.")}let r;if(r=/^(\w+)\(([^\)]*)\)/.exec(e)){let s,a=r[1],o=r[2];switch(a){case"rgb":case"rgba":if(s=/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return i(s[4]),this.setRGB(Math.min(255,parseInt(s[1],10))/255,Math.min(255,parseInt(s[2],10))/255,Math.min(255,parseInt(s[3],10))/255,t);if(s=/^\s*(\d+)\%\s*,\s*(\d+)\%\s*,\s*(\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return i(s[4]),this.setRGB(Math.min(100,parseInt(s[1],10))/100,Math.min(100,parseInt(s[2],10))/100,Math.min(100,parseInt(s[3],10))/100,t);break;case"hsl":case"hsla":if(s=/^\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)\%\s*,\s*(\d*\.?\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return i(s[4]),this.setHSL(parseFloat(s[1])/360,parseFloat(s[2])/100,parseFloat(s[3])/100,t);break;default:console.warn("THREE.Color: Unknown color model "+e)}}else if(r=/^\#([A-Fa-f\d]+)$/.exec(e)){let s=r[1],a=s.length;if(a===3)return this.setRGB(parseInt(s.charAt(0),16)/15,parseInt(s.charAt(1),16)/15,parseInt(s.charAt(2),16)/15,t);if(a===6)return this.setHex(parseInt(s,16),t);console.warn("THREE.Color: Invalid hex color "+e)}else if(e&&e.length>0)return this.setColorName(e,t);return this}setColorName(e,t=qe){let i=np[e.toLowerCase()];return i!==void 0?this.setHex(i,t):console.warn("THREE.Color: Unknown color "+e),this}clone(){return new this.constructor(this.r,this.g,this.b)}copy(e){return this.r=e.r,this.g=e.g,this.b=e.b,this}copySRGBToLinear(e){return this.r=Wn(e.r),this.g=Wn(e.g),this.b=Wn(e.b),this}copyLinearToSRGB(e){return this.r=fr(e.r),this.g=fr(e.g),this.b=fr(e.b),this}convertSRGBToLinear(){return this.copySRGBToLinear(this),this}convertLinearToSRGB(){return this.copyLinearToSRGB(this),this}getHex(e=qe){return Xe.fromWorkingColorSpace(Lt.copy(this),e),65536*Math.round(Ct(255*Lt.r,0,255))+256*Math.round(Ct(255*Lt.g,0,255))+Math.round(Ct(255*Lt.b,0,255))}getHexString(e=qe){return("000000"+this.getHex(e).toString(16)).slice(-6)}getHSL(e,t=Xe.workingColorSpace){Xe.fromWorkingColorSpace(Lt.copy(this),t);let i=Lt.r,r=Lt.g,s=Lt.b,a=Math.max(i,r,s),o=Math.min(i,r,s),l,c,h=(o+a)/2;if(o===a)l=0,c=0;else{let d=a-o;switch(c=h<=.5?d/(a+o):d/(2-a-o),a){case i:l=(r-s)/d+(r<s?6:0);break;case r:l=(s-i)/d+2;break;case s:l=(i-r)/d+4}l/=6}return e.h=l,e.s=c,e.l=h,e}getRGB(e,t=Xe.workingColorSpace){return Xe.fromWorkingColorSpace(Lt.copy(this),t),e.r=Lt.r,e.g=Lt.g,e.b=Lt.b,e}getStyle(e=qe){Xe.fromWorkingColorSpace(Lt.copy(this),e);let t=Lt.r,i=Lt.g,r=Lt.b;return e!==qe?`color(${e} ${t.toFixed(3)} ${i.toFixed(3)} ${r.toFixed(3)})`:`rgb(${Math.round(255*t)},${Math.round(255*i)},${Math.round(255*r)})`}offsetHSL(e,t,i){return this.getHSL(si),this.setHSL(si.h+e,si.s+t,si.l+i)}add(e){return this.r+=e.r,this.g+=e.g,this.b+=e.b,this}addColors(e,t){return this.r=e.r+t.r,this.g=e.g+t.g,this.b=e.b+t.b,this}addScalar(e){return this.r+=e,this.g+=e,this.b+=e,this}sub(e){return this.r=Math.max(0,this.r-e.r),this.g=Math.max(0,this.g-e.g),this.b=Math.max(0,this.b-e.b),this}multiply(e){return this.r*=e.r,this.g*=e.g,this.b*=e.b,this}multiplyScalar(e){return this.r*=e,this.g*=e,this.b*=e,this}lerp(e,t){return this.r+=(e.r-this.r)*t,this.g+=(e.g-this.g)*t,this.b+=(e.b-this.b)*t,this}lerpColors(e,t,i){return this.r=e.r+(t.r-e.r)*i,this.g=e.g+(t.g-e.g)*i,this.b=e.b+(t.b-e.b)*i,this}lerpHSL(e,t){this.getHSL(si),e.getHSL(Ks);let i=Ho(si.h,Ks.h,t),r=Ho(si.s,Ks.s,t),s=Ho(si.l,Ks.l,t);return this.setHSL(i,r,s),this}setFromVector3(e){return this.r=e.x,this.g=e.y,this.b=e.z,this}applyMatrix3(e){let t=this.r,i=this.g,r=this.b,s=e.elements;return this.r=s[0]*t+s[3]*i+s[6]*r,this.g=s[1]*t+s[4]*i+s[7]*r,this.b=s[2]*t+s[5]*i+s[8]*r,this}equals(e){return e.r===this.r&&e.g===this.g&&e.b===this.b}fromArray(e,t=0){return this.r=e[t],this.g=e[t+1],this.b=e[t+2],this}toArray(e=[],t=0){return e[t]=this.r,e[t+1]=this.g,e[t+2]=this.b,e}fromBufferAttribute(e,t){return this.r=e.getX(t),this.g=e.getY(t),this.b=e.getZ(t),this}toJSON(){return this.getHex()}*[Symbol.iterator](){yield this.r,yield this.g,yield this.b}},Lt=new Me;Me.NAMES=np;var jm=0,Pn=class extends ci{static get type(){return"Material"}get type(){return this.constructor.type}set type(e){}constructor(){super(),this.isMaterial=!0,Object.defineProperty(this,"id",{value:jm++}),this.uuid=Vn(),this.name="",this.blending=1,this.side=0,this.vertexColors=!1,this.opacity=1,this.transparent=!1,this.alphaHash=!1,this.blendSrc=bl,this.blendDst=Sl,this.blendEquation=Ai,this.blendSrcAlpha=null,this.blendDstAlpha=null,this.blendEquationAlpha=null,this.blendColor=new Me(0,0,0),this.blendAlpha=0,this.depthFunc=3,this.depthTest=!0,this.depthWrite=!0,this.stencilWriteMask=255,this.stencilFunc=519,this.stencilRef=0,this.stencilFuncMask=255,this.stencilFail=qi,this.stencilZFail=qi,this.stencilZPass=qi,this.stencilWrite=!1,this.clippingPlanes=null,this.clipIntersection=!1,this.clipShadows=!1,this.shadowSide=null,this.colorWrite=!0,this.precision=null,this.polygonOffset=!1,this.polygonOffsetFactor=0,this.polygonOffsetUnits=0,this.dithering=!1,this.alphaToCoverage=!1,this.premultipliedAlpha=!1,this.forceSinglePass=!1,this.visible=!0,this.toneMapped=!0,this.userData={},this.version=0,this._alphaTest=0}get alphaTest(){return this._alphaTest}set alphaTest(e){this._alphaTest>0!=e>0&&this.version++,this._alphaTest=e}onBeforeRender(){}onBeforeCompile(){}customProgramCacheKey(){return this.onBeforeCompile.toString()}setValues(e){if(e!==void 0)for(let t in e){let i=e[t];if(i===void 0){console.warn(`THREE.Material: parameter '${t}' has value of undefined.`);continue}let r=this[t];r!==void 0?r&&r.isColor?r.set(i):r&&r.isVector3&&i&&i.isVector3?r.copy(i):this[t]=i:console.warn(`THREE.Material: '${t}' is not a property of THREE.${this.type}.`)}}toJSON(e){let t=e===void 0||typeof e=="string";t&&(e={textures:{},images:{}});let i={metadata:{version:4.6,type:"Material",generator:"Material.toJSON"}};function r(s){let a=[];for(let o in s){let l=s[o];delete l.metadata,a.push(l)}return a}if(i.uuid=this.uuid,i.type=this.type,this.name!==""&&(i.name=this.name),this.color&&this.color.isColor&&(i.color=this.color.getHex()),this.roughness!==void 0&&(i.roughness=this.roughness),this.metalness!==void 0&&(i.metalness=this.metalness),this.sheen!==void 0&&(i.sheen=this.sheen),this.sheenColor&&this.sheenColor.isColor&&(i.sheenColor=this.sheenColor.getHex()),this.sheenRoughness!==void 0&&(i.sheenRoughness=this.sheenRoughness),this.emissive&&this.emissive.isColor&&(i.emissive=this.emissive.getHex()),this.emissiveIntensity!==void 0&&this.emissiveIntensity!==1&&(i.emissiveIntensity=this.emissiveIntensity),this.specular&&this.specular.isColor&&(i.specular=this.specular.getHex()),this.specularIntensity!==void 0&&(i.specularIntensity=this.specularIntensity),this.specularColor&&this.specularColor.isColor&&(i.specularColor=this.specularColor.getHex()),this.shininess!==void 0&&(i.shininess=this.shininess),this.clearcoat!==void 0&&(i.clearcoat=this.clearcoat),this.clearcoatRoughness!==void 0&&(i.clearcoatRoughness=this.clearcoatRoughness),this.clearcoatMap&&this.clearcoatMap.isTexture&&(i.clearcoatMap=this.clearcoatMap.toJSON(e).uuid),this.clearcoatRoughnessMap&&this.clearcoatRoughnessMap.isTexture&&(i.clearcoatRoughnessMap=this.clearcoatRoughnessMap.toJSON(e).uuid),this.clearcoatNormalMap&&this.clearcoatNormalMap.isTexture&&(i.clearcoatNormalMap=this.clearcoatNormalMap.toJSON(e).uuid,i.clearcoatNormalScale=this.clearcoatNormalScale.toArray()),this.dispersion!==void 0&&(i.dispersion=this.dispersion),this.iridescence!==void 0&&(i.iridescence=this.iridescence),this.iridescenceIOR!==void 0&&(i.iridescenceIOR=this.iridescenceIOR),this.iridescenceThicknessRange!==void 0&&(i.iridescenceThicknessRange=this.iridescenceThicknessRange),this.iridescenceMap&&this.iridescenceMap.isTexture&&(i.iridescenceMap=this.iridescenceMap.toJSON(e).uuid),this.iridescenceThicknessMap&&this.iridescenceThicknessMap.isTexture&&(i.iridescenceThicknessMap=this.iridescenceThicknessMap.toJSON(e).uuid),this.anisotropy!==void 0&&(i.anisotropy=this.anisotropy),this.anisotropyRotation!==void 0&&(i.anisotropyRotation=this.anisotropyRotation),this.anisotropyMap&&this.anisotropyMap.isTexture&&(i.anisotropyMap=this.anisotropyMap.toJSON(e).uuid),this.map&&this.map.isTexture&&(i.map=this.map.toJSON(e).uuid),this.matcap&&this.matcap.isTexture&&(i.matcap=this.matcap.toJSON(e).uuid),this.alphaMap&&this.alphaMap.isTexture&&(i.alphaMap=this.alphaMap.toJSON(e).uuid),this.lightMap&&this.lightMap.isTexture&&(i.lightMap=this.lightMap.toJSON(e).uuid,i.lightMapIntensity=this.lightMapIntensity),this.aoMap&&this.aoMap.isTexture&&(i.aoMap=this.aoMap.toJSON(e).uuid,i.aoMapIntensity=this.aoMapIntensity),this.bumpMap&&this.bumpMap.isTexture&&(i.bumpMap=this.bumpMap.toJSON(e).uuid,i.bumpScale=this.bumpScale),this.normalMap&&this.normalMap.isTexture&&(i.normalMap=this.normalMap.toJSON(e).uuid,i.normalMapType=this.normalMapType,i.normalScale=this.normalScale.toArray()),this.displacementMap&&this.displacementMap.isTexture&&(i.displacementMap=this.displacementMap.toJSON(e).uuid,i.displacementScale=this.displacementScale,i.displacementBias=this.displacementBias),this.roughnessMap&&this.roughnessMap.isTexture&&(i.roughnessMap=this.roughnessMap.toJSON(e).uuid),this.metalnessMap&&this.metalnessMap.isTexture&&(i.metalnessMap=this.metalnessMap.toJSON(e).uuid),this.emissiveMap&&this.emissiveMap.isTexture&&(i.emissiveMap=this.emissiveMap.toJSON(e).uuid),this.specularMap&&this.specularMap.isTexture&&(i.specularMap=this.specularMap.toJSON(e).uuid),this.specularIntensityMap&&this.specularIntensityMap.isTexture&&(i.specularIntensityMap=this.specularIntensityMap.toJSON(e).uuid),this.specularColorMap&&this.specularColorMap.isTexture&&(i.specularColorMap=this.specularColorMap.toJSON(e).uuid),this.envMap&&this.envMap.isTexture&&(i.envMap=this.envMap.toJSON(e).uuid,this.combine!==void 0&&(i.combine=this.combine)),this.envMapRotation!==void 0&&(i.envMapRotation=this.envMapRotation.toArray()),this.envMapIntensity!==void 0&&(i.envMapIntensity=this.envMapIntensity),this.reflectivity!==void 0&&(i.reflectivity=this.reflectivity),this.refractionRatio!==void 0&&(i.refractionRatio=this.refractionRatio),this.gradientMap&&this.gradientMap.isTexture&&(i.gradientMap=this.gradientMap.toJSON(e).uuid),this.transmission!==void 0&&(i.transmission=this.transmission),this.transmissionMap&&this.transmissionMap.isTexture&&(i.transmissionMap=this.transmissionMap.toJSON(e).uuid),this.thickness!==void 0&&(i.thickness=this.thickness),this.thicknessMap&&this.thicknessMap.isTexture&&(i.thicknessMap=this.thicknessMap.toJSON(e).uuid),this.attenuationDistance!==void 0&&this.attenuationDistance!==1/0&&(i.attenuationDistance=this.attenuationDistance),this.attenuationColor!==void 0&&(i.attenuationColor=this.attenuationColor.getHex()),this.size!==void 0&&(i.size=this.size),this.shadowSide!==null&&(i.shadowSide=this.shadowSide),this.sizeAttenuation!==void 0&&(i.sizeAttenuation=this.sizeAttenuation),this.blending!==1&&(i.blending=this.blending),this.side!==0&&(i.side=this.side),this.vertexColors===!0&&(i.vertexColors=!0),this.opacity<1&&(i.opacity=this.opacity),this.transparent===!0&&(i.transparent=!0),this.blendSrc!==bl&&(i.blendSrc=this.blendSrc),this.blendDst!==Sl&&(i.blendDst=this.blendDst),this.blendEquation!==Ai&&(i.blendEquation=this.blendEquation),this.blendSrcAlpha!==null&&(i.blendSrcAlpha=this.blendSrcAlpha),this.blendDstAlpha!==null&&(i.blendDstAlpha=this.blendDstAlpha),this.blendEquationAlpha!==null&&(i.blendEquationAlpha=this.blendEquationAlpha),this.blendColor&&this.blendColor.isColor&&(i.blendColor=this.blendColor.getHex()),this.blendAlpha!==0&&(i.blendAlpha=this.blendAlpha),this.depthFunc!==3&&(i.depthFunc=this.depthFunc),this.depthTest===!1&&(i.depthTest=this.depthTest),this.depthWrite===!1&&(i.depthWrite=this.depthWrite),this.colorWrite===!1&&(i.colorWrite=this.colorWrite),this.stencilWriteMask!==255&&(i.stencilWriteMask=this.stencilWriteMask),this.stencilFunc!==519&&(i.stencilFunc=this.stencilFunc),this.stencilRef!==0&&(i.stencilRef=this.stencilRef),this.stencilFuncMask!==255&&(i.stencilFuncMask=this.stencilFuncMask),this.stencilFail!==qi&&(i.stencilFail=this.stencilFail),this.stencilZFail!==qi&&(i.stencilZFail=this.stencilZFail),this.stencilZPass!==qi&&(i.stencilZPass=this.stencilZPass),this.stencilWrite===!0&&(i.stencilWrite=this.stencilWrite),this.rotation!==void 0&&this.rotation!==0&&(i.rotation=this.rotation),this.polygonOffset===!0&&(i.polygonOffset=!0),this.polygonOffsetFactor!==0&&(i.polygonOffsetFactor=this.polygonOffsetFactor),this.polygonOffsetUnits!==0&&(i.polygonOffsetUnits=this.polygonOffsetUnits),this.linewidth!==void 0&&this.linewidth!==1&&(i.linewidth=this.linewidth),this.dashSize!==void 0&&(i.dashSize=this.dashSize),this.gapSize!==void 0&&(i.gapSize=this.gapSize),this.scale!==void 0&&(i.scale=this.scale),this.dithering===!0&&(i.dithering=!0),this.alphaTest>0&&(i.alphaTest=this.alphaTest),this.alphaHash===!0&&(i.alphaHash=!0),this.alphaToCoverage===!0&&(i.alphaToCoverage=!0),this.premultipliedAlpha===!0&&(i.premultipliedAlpha=!0),this.forceSinglePass===!0&&(i.forceSinglePass=!0),this.wireframe===!0&&(i.wireframe=!0),this.wireframeLinewidth>1&&(i.wireframeLinewidth=this.wireframeLinewidth),this.wireframeLinecap!=="round"&&(i.wireframeLinecap=this.wireframeLinecap),this.wireframeLinejoin!=="round"&&(i.wireframeLinejoin=this.wireframeLinejoin),this.flatShading===!0&&(i.flatShading=!0),this.visible===!1&&(i.visible=!1),this.toneMapped===!1&&(i.toneMapped=!1),this.fog===!1&&(i.fog=!1),Object.keys(this.userData).length>0&&(i.userData=this.userData),t){let s=r(e.textures),a=r(e.images);s.length>0&&(i.textures=s),a.length>0&&(i.images=a)}return i}clone(){return new this.constructor().copy(this)}copy(e){this.name=e.name,this.blending=e.blending,this.side=e.side,this.vertexColors=e.vertexColors,this.opacity=e.opacity,this.transparent=e.transparent,this.blendSrc=e.blendSrc,this.blendDst=e.blendDst,this.blendEquation=e.blendEquation,this.blendSrcAlpha=e.blendSrcAlpha,this.blendDstAlpha=e.blendDstAlpha,this.blendEquationAlpha=e.blendEquationAlpha,this.blendColor.copy(e.blendColor),this.blendAlpha=e.blendAlpha,this.depthFunc=e.depthFunc,this.depthTest=e.depthTest,this.depthWrite=e.depthWrite,this.stencilWriteMask=e.stencilWriteMask,this.stencilFunc=e.stencilFunc,this.stencilRef=e.stencilRef,this.stencilFuncMask=e.stencilFuncMask,this.stencilFail=e.stencilFail,this.stencilZFail=e.stencilZFail,this.stencilZPass=e.stencilZPass,this.stencilWrite=e.stencilWrite;let t=e.clippingPlanes,i=null;if(t!==null){let r=t.length;i=new Array(r);for(let s=0;s!==r;++s)i[s]=t[s].clone()}return this.clippingPlanes=i,this.clipIntersection=e.clipIntersection,this.clipShadows=e.clipShadows,this.shadowSide=e.shadowSide,this.colorWrite=e.colorWrite,this.precision=e.precision,this.polygonOffset=e.polygonOffset,this.polygonOffsetFactor=e.polygonOffsetFactor,this.polygonOffsetUnits=e.polygonOffsetUnits,this.dithering=e.dithering,this.alphaTest=e.alphaTest,this.alphaHash=e.alphaHash,this.alphaToCoverage=e.alphaToCoverage,this.premultipliedAlpha=e.premultipliedAlpha,this.forceSinglePass=e.forceSinglePass,this.visible=e.visible,this.toneMapped=e.toneMapped,this.userData=JSON.parse(JSON.stringify(e.userData)),this}dispose(){this.dispatchEvent({type:"dispose"})}set needsUpdate(e){e===!0&&this.version++}onBuild(){console.warn("Material: onBuild() has been removed.")}},nt=class extends Pn{static get type(){return"MeshBasicMaterial"}constructor(e){super(),this.isMeshBasicMaterial=!0,this.color=new Me(16777215),this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new yn,this.combine=0,this.reflectivity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.specularMap=e.specularMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.combine=e.combine,this.reflectivity=e.reflectivity,this.refractionRatio=e.refractionRatio,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.fog=e.fog,this}},Xx=qm();function qm(){let n=new ArrayBuffer(4),e=new Float32Array(n),t=new Uint32Array(n),i=new Uint32Array(512),r=new Uint32Array(512);for(let l=0;l<256;++l){let c=l-127;c<-27?(i[l]=0,i[256|l]=32768,r[l]=24,r[256|l]=24):c<-14?(i[l]=1024>>-c-14,i[256|l]=1024>>-c-14|32768,r[l]=-c-1,r[256|l]=-c-1):c<=15?(i[l]=c+15<<10,i[256|l]=c+15<<10|32768,r[l]=13,r[256|l]=13):c<128?(i[l]=31744,i[256|l]=64512,r[l]=24,r[256|l]=24):(i[l]=31744,i[256|l]=64512,r[l]=13,r[256|l]=13)}let s=new Uint32Array(2048),a=new Uint32Array(64),o=new Uint32Array(64);for(let l=1;l<1024;++l){let c=l<<13,h=0;for(;!(8388608&c);)c<<=1,h-=8388608;c&=-8388609,h+=947912704,s[l]=c|h}for(let l=1024;l<2048;++l)s[l]=939524096+(l-1024<<13);for(let l=1;l<31;++l)a[l]=l<<23;a[31]=1199570944,a[32]=2147483648;for(let l=33;l<63;++l)a[l]=2147483648+(l-32<<23);a[63]=3347054592;for(let l=1;l<64;++l)l!==32&&(o[l]=1024);return{floatView:e,uint32View:t,baseTable:i,shiftTable:r,mantissaTable:s,exponentTable:a,offsetTable:o}}var vt=new b,Zs=new ne,$e=class{constructor(e,t,i=!1){if(Array.isArray(e))throw new TypeError("THREE.BufferAttribute: array should be a Typed Array.");this.isBufferAttribute=!0,this.name="",this.array=e,this.itemSize=t,this.count=e!==void 0?e.length/t:0,this.normalized=i,this.usage=ec,this.updateRanges=[],this.gpuType=Rn,this.version=0}onUploadCallback(){}set needsUpdate(e){e===!0&&this.version++}setUsage(e){return this.usage=e,this}addUpdateRange(e,t){this.updateRanges.push({start:e,count:t})}clearUpdateRanges(){this.updateRanges.length=0}copy(e){return this.name=e.name,this.array=new e.array.constructor(e.array),this.itemSize=e.itemSize,this.count=e.count,this.normalized=e.normalized,this.usage=e.usage,this.gpuType=e.gpuType,this}copyAt(e,t,i){e*=this.itemSize,i*=t.itemSize;for(let r=0,s=this.itemSize;r<s;r++)this.array[e+r]=t.array[i+r];return this}copyArray(e){return this.array.set(e),this}applyMatrix3(e){if(this.itemSize===2)for(let t=0,i=this.count;t<i;t++)Zs.fromBufferAttribute(this,t),Zs.applyMatrix3(e),this.setXY(t,Zs.x,Zs.y);else if(this.itemSize===3)for(let t=0,i=this.count;t<i;t++)vt.fromBufferAttribute(this,t),vt.applyMatrix3(e),this.setXYZ(t,vt.x,vt.y,vt.z);return this}applyMatrix4(e){for(let t=0,i=this.count;t<i;t++)vt.fromBufferAttribute(this,t),vt.applyMatrix4(e),this.setXYZ(t,vt.x,vt.y,vt.z);return this}applyNormalMatrix(e){for(let t=0,i=this.count;t<i;t++)vt.fromBufferAttribute(this,t),vt.applyNormalMatrix(e),this.setXYZ(t,vt.x,vt.y,vt.z);return this}transformDirection(e){for(let t=0,i=this.count;t<i;t++)vt.fromBufferAttribute(this,t),vt.transformDirection(e),this.setXYZ(t,vt.x,vt.y,vt.z);return this}set(e,t=0){return this.array.set(e,t),this}getComponent(e,t){let i=this.array[e*this.itemSize+t];return this.normalized&&(i=An(i,this.array)),i}setComponent(e,t,i){return this.normalized&&(i=Ze(i,this.array)),this.array[e*this.itemSize+t]=i,this}getX(e){let t=this.array[e*this.itemSize];return this.normalized&&(t=An(t,this.array)),t}setX(e,t){return this.normalized&&(t=Ze(t,this.array)),this.array[e*this.itemSize]=t,this}getY(e){let t=this.array[e*this.itemSize+1];return this.normalized&&(t=An(t,this.array)),t}setY(e,t){return this.normalized&&(t=Ze(t,this.array)),this.array[e*this.itemSize+1]=t,this}getZ(e){let t=this.array[e*this.itemSize+2];return this.normalized&&(t=An(t,this.array)),t}setZ(e,t){return this.normalized&&(t=Ze(t,this.array)),this.array[e*this.itemSize+2]=t,this}getW(e){let t=this.array[e*this.itemSize+3];return this.normalized&&(t=An(t,this.array)),t}setW(e,t){return this.normalized&&(t=Ze(t,this.array)),this.array[e*this.itemSize+3]=t,this}setXY(e,t,i){return e*=this.itemSize,this.normalized&&(t=Ze(t,this.array),i=Ze(i,this.array)),this.array[e+0]=t,this.array[e+1]=i,this}setXYZ(e,t,i,r){return e*=this.itemSize,this.normalized&&(t=Ze(t,this.array),i=Ze(i,this.array),r=Ze(r,this.array)),this.array[e+0]=t,this.array[e+1]=i,this.array[e+2]=r,this}setXYZW(e,t,i,r,s){return e*=this.itemSize,this.normalized&&(t=Ze(t,this.array),i=Ze(i,this.array),r=Ze(r,this.array),s=Ze(s,this.array)),this.array[e+0]=t,this.array[e+1]=i,this.array[e+2]=r,this.array[e+3]=s,this}onUpload(e){return this.onUploadCallback=e,this}clone(){return new this.constructor(this.array,this.itemSize).copy(this)}toJSON(){let e={itemSize:this.itemSize,type:this.array.constructor.name,array:Array.from(this.array),normalized:this.normalized};return this.name!==""&&(e.name=this.name),this.usage!==ec&&(e.usage=this.usage),e}};var Ua=class extends $e{constructor(e,t,i){super(new Uint16Array(e),t,i)}};var Da=class extends $e{constructor(e,t,i){super(new Uint32Array(e),t,i)}};var be=class extends $e{constructor(e,t,i){super(new Float32Array(e),t,i)}},Ym=0,tn=new Ce,sl=new Pt,ir=new b,$t=new gn,Xr=new gn,Et=new b,We=class n extends ci{constructor(){super(),this.isBufferGeometry=!0,Object.defineProperty(this,"id",{value:Ym++}),this.uuid=Vn(),this.name="",this.type="BufferGeometry",this.index=null,this.indirect=null,this.attributes={},this.morphAttributes={},this.morphTargetsRelative=!1,this.groups=[],this.boundingBox=null,this.boundingSphere=null,this.drawRange={start:0,count:1/0},this.userData={}}getIndex(){return this.index}setIndex(e){return Array.isArray(e)?this.index=new(tp(e)?Da:Ua)(e,1):this.index=e,this}setIndirect(e){return this.indirect=e,this}getIndirect(){return this.indirect}getAttribute(e){return this.attributes[e]}setAttribute(e,t){return this.attributes[e]=t,this}deleteAttribute(e){return delete this.attributes[e],this}hasAttribute(e){return this.attributes[e]!==void 0}addGroup(e,t,i=0){this.groups.push({start:e,count:t,materialIndex:i})}clearGroups(){this.groups=[]}setDrawRange(e,t){this.drawRange.start=e,this.drawRange.count=t}applyMatrix4(e){let t=this.attributes.position;t!==void 0&&(t.applyMatrix4(e),t.needsUpdate=!0);let i=this.attributes.normal;if(i!==void 0){let s=new Ie().getNormalMatrix(e);i.applyNormalMatrix(s),i.needsUpdate=!0}let r=this.attributes.tangent;return r!==void 0&&(r.transformDirection(e),r.needsUpdate=!0),this.boundingBox!==null&&this.computeBoundingBox(),this.boundingSphere!==null&&this.computeBoundingSphere(),this}applyQuaternion(e){return tn.makeRotationFromQuaternion(e),this.applyMatrix4(tn),this}rotateX(e){return tn.makeRotationX(e),this.applyMatrix4(tn),this}rotateY(e){return tn.makeRotationY(e),this.applyMatrix4(tn),this}rotateZ(e){return tn.makeRotationZ(e),this.applyMatrix4(tn),this}translate(e,t,i){return tn.makeTranslation(e,t,i),this.applyMatrix4(tn),this}scale(e,t,i){return tn.makeScale(e,t,i),this.applyMatrix4(tn),this}lookAt(e){return sl.lookAt(e),sl.updateMatrix(),this.applyMatrix4(sl.matrix),this}center(){return this.computeBoundingBox(),this.boundingBox.getCenter(ir).negate(),this.translate(ir.x,ir.y,ir.z),this}setFromPoints(e){let t=this.getAttribute("position");if(t===void 0){let i=[];for(let r=0,s=e.length;r<s;r++){let a=e[r];i.push(a.x,a.y,a.z||0)}this.setAttribute("position",new be(i,3))}else{for(let i=0,r=t.count;i<r;i++){let s=e[i];t.setXYZ(i,s.x,s.y,s.z||0)}e.length>t.count&&console.warn("THREE.BufferGeometry: Buffer size too small for points data. Use .dispose() and create a new geometry."),t.needsUpdate=!0}return this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new gn);let e=this.attributes.position,t=this.morphAttributes.position;if(e&&e.isGLBufferAttribute)return console.error("THREE.BufferGeometry.computeBoundingBox(): GLBufferAttribute requires a manual bounding box.",this),void this.boundingBox.set(new b(-1/0,-1/0,-1/0),new b(1/0,1/0,1/0));if(e!==void 0){if(this.boundingBox.setFromBufferAttribute(e),t)for(let i=0,r=t.length;i<r;i++){let s=t[i];$t.setFromBufferAttribute(s),this.morphTargetsRelative?(Et.addVectors(this.boundingBox.min,$t.min),this.boundingBox.expandByPoint(Et),Et.addVectors(this.boundingBox.max,$t.max),this.boundingBox.expandByPoint(Et)):(this.boundingBox.expandByPoint($t.min),this.boundingBox.expandByPoint($t.max))}}else this.boundingBox.makeEmpty();(isNaN(this.boundingBox.min.x)||isNaN(this.boundingBox.min.y)||isNaN(this.boundingBox.min.z))&&console.error('THREE.BufferGeometry.computeBoundingBox(): Computed min/max have NaN values. The "position" attribute is likely to have NaN values.',this)}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new vn);let e=this.attributes.position,t=this.morphAttributes.position;if(e&&e.isGLBufferAttribute)return console.error("THREE.BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.",this),void this.boundingSphere.set(new b,1/0);if(e){let i=this.boundingSphere.center;if($t.setFromBufferAttribute(e),t)for(let s=0,a=t.length;s<a;s++){let o=t[s];Xr.setFromBufferAttribute(o),this.morphTargetsRelative?(Et.addVectors($t.min,Xr.min),$t.expandByPoint(Et),Et.addVectors($t.max,Xr.max),$t.expandByPoint(Et)):($t.expandByPoint(Xr.min),$t.expandByPoint(Xr.max))}$t.getCenter(i);let r=0;for(let s=0,a=e.count;s<a;s++)Et.fromBufferAttribute(e,s),r=Math.max(r,i.distanceToSquared(Et));if(t)for(let s=0,a=t.length;s<a;s++){let o=t[s],l=this.morphTargetsRelative;for(let c=0,h=o.count;c<h;c++)Et.fromBufferAttribute(o,c),l&&(ir.fromBufferAttribute(e,c),Et.add(ir)),r=Math.max(r,i.distanceToSquared(Et))}this.boundingSphere.radius=Math.sqrt(r),isNaN(this.boundingSphere.radius)&&console.error('THREE.BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.',this)}}computeTangents(){let e=this.index,t=this.attributes;if(e===null||t.position===void 0||t.normal===void 0||t.uv===void 0)return void console.error("THREE.BufferGeometry: .computeTangents() failed. Missing required attributes (index, position, normal or uv)");let i=t.position,r=t.normal,s=t.uv;this.hasAttribute("tangent")===!1&&this.setAttribute("tangent",new $e(new Float32Array(4*i.count),4));let a=this.getAttribute("tangent"),o=[],l=[];for(let I=0;I<i.count;I++)o[I]=new b,l[I]=new b;let c=new b,h=new b,d=new b,u=new ne,p=new ne,m=new ne,g=new b,f=new b;function v(I,D,B){c.fromBufferAttribute(i,I),h.fromBufferAttribute(i,D),d.fromBufferAttribute(i,B),u.fromBufferAttribute(s,I),p.fromBufferAttribute(s,D),m.fromBufferAttribute(s,B),h.sub(c),d.sub(c),p.sub(u),m.sub(u);let O=1/(p.x*m.y-m.x*p.y);isFinite(O)&&(g.copy(h).multiplyScalar(m.y).addScaledVector(d,-p.y).multiplyScalar(O),f.copy(d).multiplyScalar(p.x).addScaledVector(h,-m.x).multiplyScalar(O),o[I].add(g),o[D].add(g),o[B].add(g),l[I].add(f),l[D].add(f),l[B].add(f))}let y=this.groups;y.length===0&&(y=[{start:0,count:e.count}]);for(let I=0,D=y.length;I<D;++I){let B=y[I],O=B.start;for(let z=O,X=O+B.count;z<X;z+=3)v(e.getX(z+0),e.getX(z+1),e.getX(z+2))}let x=new b,_=new b,M=new b,T=new b;function C(I){M.fromBufferAttribute(r,I),T.copy(M);let D=o[I];x.copy(D),x.sub(M.multiplyScalar(M.dot(D))).normalize(),_.crossVectors(T,D);let B=_.dot(l[I])<0?-1:1;a.setXYZW(I,x.x,x.y,x.z,B)}for(let I=0,D=y.length;I<D;++I){let B=y[I],O=B.start;for(let z=O,X=O+B.count;z<X;z+=3)C(e.getX(z+0)),C(e.getX(z+1)),C(e.getX(z+2))}}computeVertexNormals(){let e=this.index,t=this.getAttribute("position");if(t!==void 0){let i=this.getAttribute("normal");if(i===void 0)i=new $e(new Float32Array(3*t.count),3),this.setAttribute("normal",i);else for(let u=0,p=i.count;u<p;u++)i.setXYZ(u,0,0,0);let r=new b,s=new b,a=new b,o=new b,l=new b,c=new b,h=new b,d=new b;if(e)for(let u=0,p=e.count;u<p;u+=3){let m=e.getX(u+0),g=e.getX(u+1),f=e.getX(u+2);r.fromBufferAttribute(t,m),s.fromBufferAttribute(t,g),a.fromBufferAttribute(t,f),h.subVectors(a,s),d.subVectors(r,s),h.cross(d),o.fromBufferAttribute(i,m),l.fromBufferAttribute(i,g),c.fromBufferAttribute(i,f),o.add(h),l.add(h),c.add(h),i.setXYZ(m,o.x,o.y,o.z),i.setXYZ(g,l.x,l.y,l.z),i.setXYZ(f,c.x,c.y,c.z)}else for(let u=0,p=t.count;u<p;u+=3)r.fromBufferAttribute(t,u+0),s.fromBufferAttribute(t,u+1),a.fromBufferAttribute(t,u+2),h.subVectors(a,s),d.subVectors(r,s),h.cross(d),i.setXYZ(u+0,h.x,h.y,h.z),i.setXYZ(u+1,h.x,h.y,h.z),i.setXYZ(u+2,h.x,h.y,h.z);this.normalizeNormals(),i.needsUpdate=!0}}normalizeNormals(){let e=this.attributes.normal;for(let t=0,i=e.count;t<i;t++)Et.fromBufferAttribute(e,t),Et.normalize(),e.setXYZ(t,Et.x,Et.y,Et.z)}toNonIndexed(){function e(o,l){let c=o.array,h=o.itemSize,d=o.normalized,u=new c.constructor(l.length*h),p=0,m=0;for(let g=0,f=l.length;g<f;g++){p=o.isInterleavedBufferAttribute?l[g]*o.data.stride+o.offset:l[g]*h;for(let v=0;v<h;v++)u[m++]=c[p++]}return new $e(u,h,d)}if(this.index===null)return console.warn("THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed."),this;let t=new n,i=this.index.array,r=this.attributes;for(let o in r){let l=e(r[o],i);t.setAttribute(o,l)}let s=this.morphAttributes;for(let o in s){let l=[],c=s[o];for(let h=0,d=c.length;h<d;h++){let u=e(c[h],i);l.push(u)}t.morphAttributes[o]=l}t.morphTargetsRelative=this.morphTargetsRelative;let a=this.groups;for(let o=0,l=a.length;o<l;o++){let c=a[o];t.addGroup(c.start,c.count,c.materialIndex)}return t}toJSON(){let e={metadata:{version:4.6,type:"BufferGeometry",generator:"BufferGeometry.toJSON"}};if(e.uuid=this.uuid,e.type=this.type,this.name!==""&&(e.name=this.name),Object.keys(this.userData).length>0&&(e.userData=this.userData),this.parameters!==void 0){let l=this.parameters;for(let c in l)l[c]!==void 0&&(e[c]=l[c]);return e}e.data={attributes:{}};let t=this.index;t!==null&&(e.data.index={type:t.array.constructor.name,array:Array.prototype.slice.call(t.array)});let i=this.attributes;for(let l in i){let c=i[l];e.data.attributes[l]=c.toJSON(e.data)}let r={},s=!1;for(let l in this.morphAttributes){let c=this.morphAttributes[l],h=[];for(let d=0,u=c.length;d<u;d++){let p=c[d];h.push(p.toJSON(e.data))}h.length>0&&(r[l]=h,s=!0)}s&&(e.data.morphAttributes=r,e.data.morphTargetsRelative=this.morphTargetsRelative);let a=this.groups;a.length>0&&(e.data.groups=JSON.parse(JSON.stringify(a)));let o=this.boundingSphere;return o!==null&&(e.data.boundingSphere={center:o.center.toArray(),radius:o.radius}),e}clone(){return new this.constructor().copy(this)}copy(e){this.index=null,this.attributes={},this.morphAttributes={},this.groups=[],this.boundingBox=null,this.boundingSphere=null;let t={};this.name=e.name;let i=e.index;i!==null&&this.setIndex(i.clone(t));let r=e.attributes;for(let c in r){let h=r[c];this.setAttribute(c,h.clone(t))}let s=e.morphAttributes;for(let c in s){let h=[],d=s[c];for(let u=0,p=d.length;u<p;u++)h.push(d[u].clone(t));this.morphAttributes[c]=h}this.morphTargetsRelative=e.morphTargetsRelative;let a=e.groups;for(let c=0,h=a.length;c<h;c++){let d=a[c];this.addGroup(d.start,d.count,d.materialIndex)}let o=e.boundingBox;o!==null&&(this.boundingBox=o.clone());let l=e.boundingSphere;return l!==null&&(this.boundingSphere=l.clone()),this.drawRange.start=e.drawRange.start,this.drawRange.count=e.drawRange.count,this.userData=e.userData,this}dispose(){this.dispatchEvent({type:"dispose"})}},Ku=new Ce,bi=new Ii,Js=new vn,Zu=new b,Qs=new b,ea=new b,ta=new b,al=new b,na=new b,Ju=new b,ia=new b,oe=class extends Pt{constructor(e=new We,t=new nt){super(),this.isMesh=!0,this.type="Mesh",this.geometry=e,this.material=t,this.updateMorphTargets()}copy(e,t){return super.copy(e,t),e.morphTargetInfluences!==void 0&&(this.morphTargetInfluences=e.morphTargetInfluences.slice()),e.morphTargetDictionary!==void 0&&(this.morphTargetDictionary=Object.assign({},e.morphTargetDictionary)),this.material=Array.isArray(e.material)?e.material.slice():e.material,this.geometry=e.geometry,this}updateMorphTargets(){let e=this.geometry.morphAttributes,t=Object.keys(e);if(t.length>0){let i=e[t[0]];if(i!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let r=0,s=i.length;r<s;r++){let a=i[r].name||String(r);this.morphTargetInfluences.push(0),this.morphTargetDictionary[a]=r}}}}getVertexPosition(e,t){let i=this.geometry,r=i.attributes.position,s=i.morphAttributes.position,a=i.morphTargetsRelative;t.fromBufferAttribute(r,e);let o=this.morphTargetInfluences;if(s&&o){na.set(0,0,0);for(let l=0,c=s.length;l<c;l++){let h=o[l],d=s[l];h!==0&&(al.fromBufferAttribute(d,e),a?na.addScaledVector(al,h):na.addScaledVector(al.sub(t),h))}t.add(na)}return t}raycast(e,t){let i=this.geometry,r=this.material,s=this.matrixWorld;if(r!==void 0){if(i.boundingSphere===null&&i.computeBoundingSphere(),Js.copy(i.boundingSphere),Js.applyMatrix4(s),bi.copy(e.ray).recast(e.near),Js.containsPoint(bi.origin)===!1&&(bi.intersectSphere(Js,Zu)===null||bi.origin.distanceToSquared(Zu)>(e.far-e.near)**2))return;Ku.copy(s).invert(),bi.copy(e.ray).applyMatrix4(Ku),i.boundingBox!==null&&bi.intersectsBox(i.boundingBox)===!1||this._computeIntersections(e,t,bi)}}_computeIntersections(e,t,i){let r,s=this.geometry,a=this.material,o=s.index,l=s.attributes.position,c=s.attributes.uv,h=s.attributes.uv1,d=s.attributes.normal,u=s.groups,p=s.drawRange;if(o!==null)if(Array.isArray(a))for(let m=0,g=u.length;m<g;m++){let f=u[m],v=a[f.materialIndex];for(let y=Math.max(f.start,p.start),x=Math.min(o.count,Math.min(f.start+f.count,p.start+p.count));y<x;y+=3)r=ra(this,v,e,i,c,h,d,o.getX(y),o.getX(y+1),o.getX(y+2)),r&&(r.faceIndex=Math.floor(y/3),r.face.materialIndex=f.materialIndex,t.push(r))}else for(let m=Math.max(0,p.start),g=Math.min(o.count,p.start+p.count);m<g;m+=3)r=ra(this,a,e,i,c,h,d,o.getX(m),o.getX(m+1),o.getX(m+2)),r&&(r.faceIndex=Math.floor(m/3),t.push(r));else if(l!==void 0)if(Array.isArray(a))for(let m=0,g=u.length;m<g;m++){let f=u[m],v=a[f.materialIndex];for(let y=Math.max(f.start,p.start),x=Math.min(l.count,Math.min(f.start+f.count,p.start+p.count));y<x;y+=3)r=ra(this,v,e,i,c,h,d,y,y+1,y+2),r&&(r.faceIndex=Math.floor(y/3),r.face.materialIndex=f.materialIndex,t.push(r))}else for(let m=Math.max(0,p.start),g=Math.min(l.count,p.start+p.count);m<g;m+=3)r=ra(this,a,e,i,c,h,d,m,m+1,m+2),r&&(r.faceIndex=Math.floor(m/3),t.push(r))}};function ra(n,e,t,i,r,s,a,o,l,c){n.getVertexPosition(o,Qs),n.getVertexPosition(l,ea),n.getVertexPosition(c,ta);let h=(function(d,u,p,m,g,f,v,y){let x;if(x=u.side===1?m.intersectTriangle(v,f,g,!0,y):m.intersectTriangle(g,f,v,u.side===0,y),x===null)return null;ia.copy(y),ia.applyMatrix4(d.matrixWorld);let _=p.ray.origin.distanceTo(ia);return _<p.near||_>p.far?null:{distance:_,point:ia.clone(),object:d}})(n,e,t,i,Qs,ea,ta,Ju);if(h){let d=new b;Hn.getBarycoord(Ju,Qs,ea,ta,d),r&&(h.uv=Hn.getInterpolatedAttribute(r,o,l,c,d,new ne)),s&&(h.uv1=Hn.getInterpolatedAttribute(s,o,l,c,d,new ne)),a&&(h.normal=Hn.getInterpolatedAttribute(a,o,l,c,d,new b),h.normal.dot(i.direction)>0&&h.normal.multiplyScalar(-1));let u={a:o,b:l,c,normal:new b,materialIndex:0};Hn.getNormal(Qs,ea,ta,u.normal),h.face=u,h.barycoord=d}return h}var ut=class n extends We{constructor(e=1,t=1,i=1,r=1,s=1,a=1){super(),this.type="BoxGeometry",this.parameters={width:e,height:t,depth:i,widthSegments:r,heightSegments:s,depthSegments:a};let o=this;r=Math.floor(r),s=Math.floor(s),a=Math.floor(a);let l=[],c=[],h=[],d=[],u=0,p=0;function m(g,f,v,y,x,_,M,T,C,I,D){let B=_/C,O=M/I,z=_/2,X=M/2,V=T/2,Y=C+1,Z=I+1,re=0,ie=0,ge=new b;for(let _e=0;_e<Z;_e++){let te=_e*O-X;for(let ae=0;ae<Y;ae++){let pe=ae*B-z;ge[g]=pe*y,ge[f]=te*x,ge[v]=V,c.push(ge.x,ge.y,ge.z),ge[g]=0,ge[f]=0,ge[v]=T>0?1:-1,h.push(ge.x,ge.y,ge.z),d.push(ae/C),d.push(1-_e/I),re+=1}}for(let _e=0;_e<I;_e++)for(let te=0;te<C;te++){let ae=u+te+Y*_e,pe=u+te+Y*(_e+1),fe=u+(te+1)+Y*(_e+1),ce=u+(te+1)+Y*_e;l.push(ae,pe,ce),l.push(pe,fe,ce),ie+=6}o.addGroup(p,ie,D),p+=ie,u+=re}m("z","y","x",-1,-1,i,t,e,a,s,0),m("z","y","x",1,-1,i,t,-e,a,s,1),m("x","z","y",1,1,e,i,t,r,a,2),m("x","z","y",1,-1,e,i,-t,r,a,3),m("x","y","z",1,-1,e,t,i,r,s,4),m("x","y","z",-1,-1,e,t,-i,r,s,5),this.setIndex(l),this.setAttribute("position",new be(c,3)),this.setAttribute("normal",new be(h,3)),this.setAttribute("uv",new be(d,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.width,e.height,e.depth,e.widthSegments,e.heightSegments,e.depthSegments)}};function Mr(n){let e={};for(let t in n){e[t]={};for(let i in n[t]){let r=n[t][i];r&&(r.isColor||r.isMatrix3||r.isMatrix4||r.isVector2||r.isVector3||r.isVector4||r.isTexture||r.isQuaternion)?r.isRenderTargetTexture?(console.warn("UniformsUtils: Textures of render targets cannot be cloned via cloneUniforms() or mergeUniforms()."),e[t][i]=null):e[t][i]=r.clone():Array.isArray(r)?e[t][i]=r.slice():e[t][i]=r}}return e}function kt(n){let e={};for(let t=0;t<n.length;t++){let i=Mr(n[t]);for(let r in i)e[r]=i[r]}return e}function ip(n){let e=n.getRenderTarget();return e===null?n.outputColorSpace:e.isXRRenderTarget===!0?e.texture.colorSpace:Xe.workingColorSpace}var $m={clone:Mr,merge:kt},Dt=class extends Pn{static get type(){return"ShaderMaterial"}constructor(e){super(),this.isShaderMaterial=!0,this.defines={},this.uniforms={},this.uniformsGroups=[],this.vertexShader=`void main() {
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,this.fragmentShader=`void main() {
	gl_FragColor = vec4( 1.0, 0.0, 0.0, 1.0 );
}`,this.linewidth=1,this.wireframe=!1,this.wireframeLinewidth=1,this.fog=!1,this.lights=!1,this.clipping=!1,this.forceSinglePass=!0,this.extensions={clipCullDistance:!1,multiDraw:!1},this.defaultAttributeValues={color:[1,1,1],uv:[0,0],uv1:[0,0]},this.index0AttributeName=void 0,this.uniformsNeedUpdate=!1,this.glslVersion=null,e!==void 0&&this.setValues(e)}copy(e){return super.copy(e),this.fragmentShader=e.fragmentShader,this.vertexShader=e.vertexShader,this.uniforms=Mr(e.uniforms),this.uniformsGroups=(function(t){let i=[];for(let r=0;r<t.length;r++)i.push(t[r].clone());return i})(e.uniformsGroups),this.defines=Object.assign({},e.defines),this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.fog=e.fog,this.lights=e.lights,this.clipping=e.clipping,this.extensions=Object.assign({},e.extensions),this.glslVersion=e.glslVersion,this}toJSON(e){let t=super.toJSON(e);t.glslVersion=this.glslVersion,t.uniforms={};for(let r in this.uniforms){let s=this.uniforms[r].value;s&&s.isTexture?t.uniforms[r]={type:"t",value:s.toJSON(e).uuid}:s&&s.isColor?t.uniforms[r]={type:"c",value:s.getHex()}:s&&s.isVector2?t.uniforms[r]={type:"v2",value:s.toArray()}:s&&s.isVector3?t.uniforms[r]={type:"v3",value:s.toArray()}:s&&s.isVector4?t.uniforms[r]={type:"v4",value:s.toArray()}:s&&s.isMatrix3?t.uniforms[r]={type:"m3",value:s.toArray()}:s&&s.isMatrix4?t.uniforms[r]={type:"m4",value:s.toArray()}:t.uniforms[r]={value:s}}Object.keys(this.defines).length>0&&(t.defines=this.defines),t.vertexShader=this.vertexShader,t.fragmentShader=this.fragmentShader,t.lights=this.lights,t.clipping=this.clipping;let i={};for(let r in this.extensions)this.extensions[r]===!0&&(i[r]=!0);return Object.keys(i).length>0&&(t.extensions=i),t}},ls=class extends Pt{constructor(){super(),this.isCamera=!0,this.type="Camera",this.matrixWorldInverse=new Ce,this.projectionMatrix=new Ce,this.projectionMatrixInverse=new Ce,this.coordinateSystem=_r}copy(e,t){return super.copy(e,t),this.matrixWorldInverse.copy(e.matrixWorldInverse),this.projectionMatrix.copy(e.projectionMatrix),this.projectionMatrixInverse.copy(e.projectionMatrixInverse),this.coordinateSystem=e.coordinateSystem,this}getWorldDirection(e){return super.getWorldDirection(e).negate()}updateMatrixWorld(e){super.updateMatrixWorld(e),this.matrixWorldInverse.copy(this.matrixWorld).invert()}updateWorldMatrix(e,t){super.updateWorldMatrix(e,t),this.matrixWorldInverse.copy(this.matrixWorld).invert()}clone(){return new this.constructor().copy(this)}},ai=new b,Qu=new ne,ed=new ne,Ut=class extends ls{constructor(e=50,t=1,i=.1,r=2e3){super(),this.isPerspectiveCamera=!0,this.type="PerspectiveCamera",this.fov=e,this.zoom=1,this.near=i,this.far=r,this.focus=10,this.aspect=t,this.view=null,this.filmGauge=35,this.filmOffset=0,this.updateProjectionMatrix()}copy(e,t){return super.copy(e,t),this.fov=e.fov,this.zoom=e.zoom,this.near=e.near,this.far=e.far,this.focus=e.focus,this.aspect=e.aspect,this.view=e.view===null?null:Object.assign({},e.view),this.filmGauge=e.filmGauge,this.filmOffset=e.filmOffset,this}setFocalLength(e){let t=.5*this.getFilmHeight()/e;this.fov=2*tc*Math.atan(t),this.updateProjectionMatrix()}getFocalLength(){let e=Math.tan(.5*Aa*this.fov);return .5*this.getFilmHeight()/e}getEffectiveFOV(){return 2*tc*Math.atan(Math.tan(.5*Aa*this.fov)/this.zoom)}getFilmWidth(){return this.filmGauge*Math.min(this.aspect,1)}getFilmHeight(){return this.filmGauge/Math.max(this.aspect,1)}getViewBounds(e,t,i){ai.set(-1,-1,.5).applyMatrix4(this.projectionMatrixInverse),t.set(ai.x,ai.y).multiplyScalar(-e/ai.z),ai.set(1,1,.5).applyMatrix4(this.projectionMatrixInverse),i.set(ai.x,ai.y).multiplyScalar(-e/ai.z)}getViewSize(e,t){return this.getViewBounds(e,Qu,ed),t.subVectors(ed,Qu)}setViewOffset(e,t,i,r,s,a){this.aspect=e/t,this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=e,this.view.fullHeight=t,this.view.offsetX=i,this.view.offsetY=r,this.view.width=s,this.view.height=a,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){let e=this.near,t=e*Math.tan(.5*Aa*this.fov)/this.zoom,i=2*t,r=this.aspect*i,s=-.5*r,a=this.view;if(this.view!==null&&this.view.enabled){let l=a.fullWidth,c=a.fullHeight;s+=a.offsetX*r/l,t-=a.offsetY*i/c,r*=a.width/l,i*=a.height/c}let o=this.filmOffset;o!==0&&(s+=e*o/this.getFilmWidth()),this.projectionMatrix.makePerspective(s,s+r,t,t-i,e,this.far,this.coordinateSystem),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(e){let t=super.toJSON(e);return t.object.fov=this.fov,t.object.zoom=this.zoom,t.object.near=this.near,t.object.far=this.far,t.object.focus=this.focus,t.object.aspect=this.aspect,this.view!==null&&(t.object.view=Object.assign({},this.view)),t.object.filmGauge=this.filmGauge,t.object.filmOffset=this.filmOffset,t}},rr=-90,sc=class extends Pt{constructor(e,t,i){super(),this.type="CubeCamera",this.renderTarget=i,this.coordinateSystem=null,this.activeMipmapLevel=0;let r=new Ut(rr,1,e,t);r.layers=this.layers,this.add(r);let s=new Ut(rr,1,e,t);s.layers=this.layers,this.add(s);let a=new Ut(rr,1,e,t);a.layers=this.layers,this.add(a);let o=new Ut(rr,1,e,t);o.layers=this.layers,this.add(o);let l=new Ut(rr,1,e,t);l.layers=this.layers,this.add(l);let c=new Ut(rr,1,e,t);c.layers=this.layers,this.add(c)}updateCoordinateSystem(){let e=this.coordinateSystem,t=this.children.concat(),[i,r,s,a,o,l]=t;for(let c of t)this.remove(c);if(e===_r)i.up.set(0,1,0),i.lookAt(1,0,0),r.up.set(0,1,0),r.lookAt(-1,0,0),s.up.set(0,0,-1),s.lookAt(0,1,0),a.up.set(0,0,1),a.lookAt(0,-1,0),o.up.set(0,1,0),o.lookAt(0,0,1),l.up.set(0,1,0),l.lookAt(0,0,-1);else{if(e!==Ca)throw new Error("THREE.CubeCamera.updateCoordinateSystem(): Invalid coordinate system: "+e);i.up.set(0,-1,0),i.lookAt(-1,0,0),r.up.set(0,-1,0),r.lookAt(1,0,0),s.up.set(0,0,1),s.lookAt(0,1,0),a.up.set(0,0,-1),a.lookAt(0,-1,0),o.up.set(0,-1,0),o.lookAt(0,0,1),l.up.set(0,-1,0),l.lookAt(0,0,-1)}for(let c of t)this.add(c),c.updateMatrixWorld()}update(e,t){this.parent===null&&this.updateMatrixWorld();let{renderTarget:i,activeMipmapLevel:r}=this;this.coordinateSystem!==e.coordinateSystem&&(this.coordinateSystem=e.coordinateSystem,this.updateCoordinateSystem());let[s,a,o,l,c,h]=this.children,d=e.getRenderTarget(),u=e.getActiveCubeFace(),p=e.getActiveMipmapLevel(),m=e.xr.enabled;e.xr.enabled=!1;let g=i.texture.generateMipmaps;i.texture.generateMipmaps=!1,e.setRenderTarget(i,0,r),e.render(t,s),e.setRenderTarget(i,1,r),e.render(t,a),e.setRenderTarget(i,2,r),e.render(t,o),e.setRenderTarget(i,3,r),e.render(t,l),e.setRenderTarget(i,4,r),e.render(t,c),i.texture.generateMipmaps=g,e.setRenderTarget(i,5,r),e.render(t,h),e.setRenderTarget(d,u,p),e.xr.enabled=m,i.texture.needsPMREMUpdate=!0}},Na=class extends Gt{constructor(e,t,i,r,s,a,o,l,c,h){super(e=e!==void 0?e:[],t=t!==void 0?t:gr,i,r,s,a,o,l,c,h),this.isCubeTexture=!0,this.flipY=!1}get images(){return this.image}set images(e){this.image=e}},ac=class extends jn{constructor(e=1,t={}){super(e,e,t),this.isWebGLCubeRenderTarget=!0;let i={width:e,height:e,depth:1},r=[i,i,i,i,i,i];this.texture=new Na(r,t.mapping,t.wrapS,t.wrapT,t.magFilter,t.minFilter,t.format,t.type,t.anisotropy,t.colorSpace),this.texture.isRenderTargetTexture=!0,this.texture.generateMipmaps=t.generateMipmaps!==void 0&&t.generateMipmaps,this.texture.minFilter=t.minFilter!==void 0?t.minFilter:Gn}fromEquirectangularTexture(e,t){this.texture.type=t.type,this.texture.colorSpace=t.colorSpace,this.texture.generateMipmaps=t.generateMipmaps,this.texture.minFilter=t.minFilter,this.texture.magFilter=t.magFilter;let i={uniforms:{tEquirect:{value:null}},vertexShader:`

				varying vec3 vWorldDirection;

				vec3 transformDirection( in vec3 dir, in mat4 matrix ) {

					return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );

				}

				void main() {

					vWorldDirection = transformDirection( position, modelMatrix );

					#include <begin_vertex>
					#include <project_vertex>

				}
			`,fragmentShader:`

				uniform sampler2D tEquirect;

				varying vec3 vWorldDirection;

				#include <common>

				void main() {

					vec3 direction = normalize( vWorldDirection );

					vec2 sampleUV = equirectUv( direction );

					gl_FragColor = texture2D( tEquirect, sampleUV );

				}
			`},r=new ut(5,5,5),s=new Dt({name:"CubemapFromEquirect",uniforms:Mr(i.uniforms),vertexShader:i.vertexShader,fragmentShader:i.fragmentShader,side:1,blending:0});s.uniforms.tEquirect.value=t;let a=new oe(r,s),o=t.minFilter;return t.minFilter===dr&&(t.minFilter=Gn),new sc(1,10,this).update(e,a),t.minFilter=o,a.geometry.dispose(),a.material.dispose(),this}clear(e,t,i,r){let s=e.getRenderTarget();for(let a=0;a<6;a++)e.setRenderTarget(this,a),e.clear(t,i,r);e.setRenderTarget(s)}},ol=new b,Km=new b,Zm=new Ie,kn=class{constructor(e=new b(1,0,0),t=0){this.isPlane=!0,this.normal=e,this.constant=t}set(e,t){return this.normal.copy(e),this.constant=t,this}setComponents(e,t,i,r){return this.normal.set(e,t,i),this.constant=r,this}setFromNormalAndCoplanarPoint(e,t){return this.normal.copy(e),this.constant=-t.dot(this.normal),this}setFromCoplanarPoints(e,t,i){let r=ol.subVectors(i,t).cross(Km.subVectors(e,t)).normalize();return this.setFromNormalAndCoplanarPoint(r,e),this}copy(e){return this.normal.copy(e.normal),this.constant=e.constant,this}normalize(){let e=1/this.normal.length();return this.normal.multiplyScalar(e),this.constant*=e,this}negate(){return this.constant*=-1,this.normal.negate(),this}distanceToPoint(e){return this.normal.dot(e)+this.constant}distanceToSphere(e){return this.distanceToPoint(e.center)-e.radius}projectPoint(e,t){return t.copy(e).addScaledVector(this.normal,-this.distanceToPoint(e))}intersectLine(e,t){let i=e.delta(ol),r=this.normal.dot(i);if(r===0)return this.distanceToPoint(e.start)===0?t.copy(e.start):null;let s=-(e.start.dot(this.normal)+this.constant)/r;return s<0||s>1?null:t.copy(e.start).addScaledVector(i,s)}intersectsLine(e){let t=this.distanceToPoint(e.start),i=this.distanceToPoint(e.end);return t<0&&i>0||i<0&&t>0}intersectsBox(e){return e.intersectsPlane(this)}intersectsSphere(e){return e.intersectsPlane(this)}coplanarPoint(e){return e.copy(this.normal).multiplyScalar(-this.constant)}applyMatrix4(e,t){let i=t||Zm.getNormalMatrix(e),r=this.coplanarPoint(ol).applyMatrix4(e),s=this.normal.applyMatrix3(i).normalize();return this.constant=-r.dot(s),this}translate(e){return this.constant-=e.dot(this.normal),this}equals(e){return e.normal.equals(this.normal)&&e.constant===this.constant}clone(){return new this.constructor().copy(this)}},Si=new vn,sa=new b,br=class{constructor(e=new kn,t=new kn,i=new kn,r=new kn,s=new kn,a=new kn){this.planes=[e,t,i,r,s,a]}set(e,t,i,r,s,a){let o=this.planes;return o[0].copy(e),o[1].copy(t),o[2].copy(i),o[3].copy(r),o[4].copy(s),o[5].copy(a),this}copy(e){let t=this.planes;for(let i=0;i<6;i++)t[i].copy(e.planes[i]);return this}setFromProjectionMatrix(e,t=2e3){let i=this.planes,r=e.elements,s=r[0],a=r[1],o=r[2],l=r[3],c=r[4],h=r[5],d=r[6],u=r[7],p=r[8],m=r[9],g=r[10],f=r[11],v=r[12],y=r[13],x=r[14],_=r[15];if(i[0].setComponents(l-s,u-c,f-p,_-v).normalize(),i[1].setComponents(l+s,u+c,f+p,_+v).normalize(),i[2].setComponents(l+a,u+h,f+m,_+y).normalize(),i[3].setComponents(l-a,u-h,f-m,_-y).normalize(),i[4].setComponents(l-o,u-d,f-g,_-x).normalize(),t===_r)i[5].setComponents(l+o,u+d,f+g,_+x).normalize();else{if(t!==Ca)throw new Error("THREE.Frustum.setFromProjectionMatrix(): Invalid coordinate system: "+t);i[5].setComponents(o,d,g,x).normalize()}return this}intersectsObject(e){if(e.boundingSphere!==void 0)e.boundingSphere===null&&e.computeBoundingSphere(),Si.copy(e.boundingSphere).applyMatrix4(e.matrixWorld);else{let t=e.geometry;t.boundingSphere===null&&t.computeBoundingSphere(),Si.copy(t.boundingSphere).applyMatrix4(e.matrixWorld)}return this.intersectsSphere(Si)}intersectsSprite(e){return Si.center.set(0,0,0),Si.radius=.7071067811865476,Si.applyMatrix4(e.matrixWorld),this.intersectsSphere(Si)}intersectsSphere(e){let t=this.planes,i=e.center,r=-e.radius;for(let s=0;s<6;s++)if(t[s].distanceToPoint(i)<r)return!1;return!0}intersectsBox(e){let t=this.planes;for(let i=0;i<6;i++){let r=t[i];if(sa.x=r.normal.x>0?e.max.x:e.min.x,sa.y=r.normal.y>0?e.max.y:e.min.y,sa.z=r.normal.z>0?e.max.z:e.min.z,r.distanceToPoint(sa)<0)return!1}return!0}containsPoint(e){let t=this.planes;for(let i=0;i<6;i++)if(t[i].distanceToPoint(e)<0)return!1;return!0}clone(){return new this.constructor().copy(this)}};function rp(){let n=null,e=!1,t=null,i=null;function r(s,a){t(s,a),i=n.requestAnimationFrame(r)}return{start:function(){e!==!0&&t!==null&&(i=n.requestAnimationFrame(r),e=!0)},stop:function(){n.cancelAnimationFrame(i),e=!1},setAnimationLoop:function(s){t=s},setContext:function(s){n=s}}}function Jm(n){let e=new WeakMap;return{get:function(t){return t.isInterleavedBufferAttribute&&(t=t.data),e.get(t)},remove:function(t){t.isInterleavedBufferAttribute&&(t=t.data);let i=e.get(t);i&&(n.deleteBuffer(i.buffer),e.delete(t))},update:function(t,i){if(t.isInterleavedBufferAttribute&&(t=t.data),t.isGLBufferAttribute){let s=e.get(t);return void((!s||s.version<t.version)&&e.set(t,{buffer:t.buffer,type:t.type,bytesPerElement:t.elementSize,version:t.version}))}let r=e.get(t);if(r===void 0)e.set(t,(function(s,a){let o=s.array,l=s.usage,c=o.byteLength,h=n.createBuffer(),d;if(n.bindBuffer(a,h),n.bufferData(a,o,l),s.onUploadCallback(),o instanceof Float32Array)d=n.FLOAT;else if(o instanceof Uint16Array)d=s.isFloat16BufferAttribute?n.HALF_FLOAT:n.UNSIGNED_SHORT;else if(o instanceof Int16Array)d=n.SHORT;else if(o instanceof Uint32Array)d=n.UNSIGNED_INT;else if(o instanceof Int32Array)d=n.INT;else if(o instanceof Int8Array)d=n.BYTE;else if(o instanceof Uint8Array)d=n.UNSIGNED_BYTE;else{if(!(o instanceof Uint8ClampedArray))throw new Error("THREE.WebGLAttributes: Unsupported buffer data format: "+o);d=n.UNSIGNED_BYTE}return{buffer:h,type:d,bytesPerElement:o.BYTES_PER_ELEMENT,version:s.version,size:c}})(t,i));else if(r.version<t.version){if(r.size!==t.array.byteLength)throw new Error("THREE.WebGLAttributes: The size of the buffer attribute's array buffer does not match the original size. Resizing buffer attributes is not supported.");(function(s,a,o){let l=a.array,c=a.updateRanges;if(n.bindBuffer(o,s),c.length===0)n.bufferSubData(o,0,l);else{c.sort(((d,u)=>d.start-u.start));let h=0;for(let d=1;d<c.length;d++){let u=c[h],p=c[d];p.start<=u.start+u.count+1?u.count=Math.max(u.count,p.start+p.count-u.start):(++h,c[h]=p)}c.length=h+1;for(let d=0,u=c.length;d<u;d++){let p=c[d];n.bufferSubData(o,p.start*l.BYTES_PER_ELEMENT,l,p.start,p.count)}a.clearUpdateRanges()}a.onUploadCallback()})(r.buffer,t,i),r.version=t.version}}}}var dt=class n extends We{constructor(e=1,t=1,i=1,r=1){super(),this.type="PlaneGeometry",this.parameters={width:e,height:t,widthSegments:i,heightSegments:r};let s=e/2,a=t/2,o=Math.floor(i),l=Math.floor(r),c=o+1,h=l+1,d=e/o,u=t/l,p=[],m=[],g=[],f=[];for(let v=0;v<h;v++){let y=v*u-a;for(let x=0;x<c;x++){let _=x*d-s;m.push(_,-y,0),g.push(0,0,1),f.push(x/o),f.push(1-v/l)}}for(let v=0;v<l;v++)for(let y=0;y<o;y++){let x=y+c*v,_=y+c*(v+1),M=y+1+c*(v+1),T=y+1+c*v;p.push(x,_,T),p.push(_,M,T)}this.setIndex(p),this.setAttribute("position",new be(m,3)),this.setAttribute("normal",new be(g,3)),this.setAttribute("uv",new be(f,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.width,e.height,e.widthSegments,e.heightSegments)}},De={alphahash_fragment:`#ifdef USE_ALPHAHASH
	if ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;
#endif`,alphahash_pars_fragment:`#ifdef USE_ALPHAHASH
	const float ALPHA_HASH_SCALE = 0.05;
	float hash2D( vec2 value ) {
		return fract( 1.0e4 * sin( 17.0 * value.x + 0.1 * value.y ) * ( 0.1 + abs( sin( 13.0 * value.y + value.x ) ) ) );
	}
	float hash3D( vec3 value ) {
		return hash2D( vec2( hash2D( value.xy ), value.z ) );
	}
	float getAlphaHashThreshold( vec3 position ) {
		float maxDeriv = max(
			length( dFdx( position.xyz ) ),
			length( dFdy( position.xyz ) )
		);
		float pixScale = 1.0 / ( ALPHA_HASH_SCALE * maxDeriv );
		vec2 pixScales = vec2(
			exp2( floor( log2( pixScale ) ) ),
			exp2( ceil( log2( pixScale ) ) )
		);
		vec2 alpha = vec2(
			hash3D( floor( pixScales.x * position.xyz ) ),
			hash3D( floor( pixScales.y * position.xyz ) )
		);
		float lerpFactor = fract( log2( pixScale ) );
		float x = ( 1.0 - lerpFactor ) * alpha.x + lerpFactor * alpha.y;
		float a = min( lerpFactor, 1.0 - lerpFactor );
		vec3 cases = vec3(
			x * x / ( 2.0 * a * ( 1.0 - a ) ),
			( x - 0.5 * a ) / ( 1.0 - a ),
			1.0 - ( ( 1.0 - x ) * ( 1.0 - x ) / ( 2.0 * a * ( 1.0 - a ) ) )
		);
		float threshold = ( x < ( 1.0 - a ) )
			? ( ( x < a ) ? cases.x : cases.y )
			: cases.z;
		return clamp( threshold , 1.0e-6, 1.0 );
	}
#endif`,alphamap_fragment:`#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).g;
#endif`,alphamap_pars_fragment:`#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,alphatest_fragment:`#ifdef USE_ALPHATEST
	#ifdef ALPHA_TO_COVERAGE
	diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );
	if ( diffuseColor.a == 0.0 ) discard;
	#else
	if ( diffuseColor.a < alphaTest ) discard;
	#endif
#endif`,alphatest_pars_fragment:`#ifdef USE_ALPHATEST
	uniform float alphaTest;
#endif`,aomap_fragment:`#ifdef USE_AOMAP
	float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
	reflectedLight.indirectDiffuse *= ambientOcclusion;
	#if defined( USE_CLEARCOAT ) 
		clearcoatSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_SHEEN ) 
		sheenSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD )
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
	#endif
#endif`,aomap_pars_fragment:`#ifdef USE_AOMAP
	uniform sampler2D aoMap;
	uniform float aoMapIntensity;
#endif`,batching_pars_vertex:`#ifdef USE_BATCHING
	#if ! defined( GL_ANGLE_multi_draw )
	#define gl_DrawID _gl_DrawID
	uniform int _gl_DrawID;
	#endif
	uniform highp sampler2D batchingTexture;
	uniform highp usampler2D batchingIdTexture;
	mat4 getBatchingMatrix( const in float i ) {
		int size = textureSize( batchingTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( batchingTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( batchingTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( batchingTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( batchingTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
	float getIndirectIndex( const in int i ) {
		int size = textureSize( batchingIdTexture, 0 ).x;
		int x = i % size;
		int y = i / size;
		return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );
	}
#endif
#ifdef USE_BATCHING_COLOR
	uniform sampler2D batchingColorTexture;
	vec3 getBatchingColor( const in float i ) {
		int size = textureSize( batchingColorTexture, 0 ).x;
		int j = int( i );
		int x = j % size;
		int y = j / size;
		return texelFetch( batchingColorTexture, ivec2( x, y ), 0 ).rgb;
	}
#endif`,batching_vertex:`#ifdef USE_BATCHING
	mat4 batchingMatrix = getBatchingMatrix( getIndirectIndex( gl_DrawID ) );
#endif`,begin_vertex:`vec3 transformed = vec3( position );
#ifdef USE_ALPHAHASH
	vPosition = vec3( position );
#endif`,beginnormal_vertex:`vec3 objectNormal = vec3( normal );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif`,bsdfs:`float G_BlinnPhong_Implicit( ) {
	return 0.25;
}
float D_BlinnPhong( const in float shininess, const in float dotNH ) {
	return RECIPROCAL_PI * ( shininess * 0.5 + 1.0 ) * pow( dotNH, shininess );
}
vec3 BRDF_BlinnPhong( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 specularColor, const in float shininess ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( specularColor, 1.0, dotVH );
	float G = G_BlinnPhong_Implicit( );
	float D = D_BlinnPhong( shininess, dotNH );
	return F * ( G * D );
} // validated`,iridescence_fragment:`#ifdef USE_IRIDESCENCE
	const mat3 XYZ_TO_REC709 = mat3(
		 3.2404542, -0.9692660,  0.0556434,
		-1.5371385,  1.8760108, -0.2040259,
		-0.4985314,  0.0415560,  1.0572252
	);
	vec3 Fresnel0ToIor( vec3 fresnel0 ) {
		vec3 sqrtF0 = sqrt( fresnel0 );
		return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );
	}
	vec3 IorToFresnel0( vec3 transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );
	}
	float IorToFresnel0( float transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ));
	}
	vec3 evalSensitivity( float OPD, vec3 shift ) {
		float phase = 2.0 * PI * OPD * 1.0e-9;
		vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
		vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
		vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );
		vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - pow2( phase ) * var );
		xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * pow2( phase ) );
		xyz /= 1.0685e-7;
		vec3 rgb = XYZ_TO_REC709 * xyz;
		return rgb;
	}
	vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {
		vec3 I;
		float iridescenceIOR = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );
		float sinTheta2Sq = pow2( outsideIOR / iridescenceIOR ) * ( 1.0 - pow2( cosTheta1 ) );
		float cosTheta2Sq = 1.0 - sinTheta2Sq;
		if ( cosTheta2Sq < 0.0 ) {
			return vec3( 1.0 );
		}
		float cosTheta2 = sqrt( cosTheta2Sq );
		float R0 = IorToFresnel0( iridescenceIOR, outsideIOR );
		float R12 = F_Schlick( R0, 1.0, cosTheta1 );
		float T121 = 1.0 - R12;
		float phi12 = 0.0;
		if ( iridescenceIOR < outsideIOR ) phi12 = PI;
		float phi21 = PI - phi12;
		vec3 baseIOR = Fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) );		vec3 R1 = IorToFresnel0( baseIOR, iridescenceIOR );
		vec3 R23 = F_Schlick( R1, 1.0, cosTheta2 );
		vec3 phi23 = vec3( 0.0 );
		if ( baseIOR[ 0 ] < iridescenceIOR ) phi23[ 0 ] = PI;
		if ( baseIOR[ 1 ] < iridescenceIOR ) phi23[ 1 ] = PI;
		if ( baseIOR[ 2 ] < iridescenceIOR ) phi23[ 2 ] = PI;
		float OPD = 2.0 * iridescenceIOR * thinFilmThickness * cosTheta2;
		vec3 phi = vec3( phi21 ) + phi23;
		vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
		vec3 r123 = sqrt( R123 );
		vec3 Rs = pow2( T121 ) * R23 / ( vec3( 1.0 ) - R123 );
		vec3 C0 = R12 + Rs;
		I = C0;
		vec3 Cm = Rs - T121;
		for ( int m = 1; m <= 2; ++ m ) {
			Cm *= r123;
			vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
			I += Cm * Sm;
		}
		return max( I, vec3( 0.0 ) );
	}
#endif`,bumpmap_pars_fragment:`#ifdef USE_BUMPMAP
	uniform sampler2D bumpMap;
	uniform float bumpScale;
	vec2 dHdxy_fwd() {
		vec2 dSTdx = dFdx( vBumpMapUv );
		vec2 dSTdy = dFdy( vBumpMapUv );
		float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;
		float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;
		float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;
		return vec2( dBx, dBy );
	}
	vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
		vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );
		vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );
		vec3 vN = surf_norm;
		vec3 R1 = cross( vSigmaY, vN );
		vec3 R2 = cross( vN, vSigmaX );
		float fDet = dot( vSigmaX, R1 ) * faceDirection;
		vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
		return normalize( abs( fDet ) * surf_norm - vGrad );
	}
#endif`,clipping_planes_fragment:`#if NUM_CLIPPING_PLANES > 0
	vec4 plane;
	#ifdef ALPHA_TO_COVERAGE
		float distanceToPlane, distanceGradient;
		float clipOpacity = 1.0;
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
			distanceGradient = fwidth( distanceToPlane ) / 2.0;
			clipOpacity *= smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			if ( clipOpacity == 0.0 ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			float unionClipOpacity = 1.0;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
				distanceGradient = fwidth( distanceToPlane ) / 2.0;
				unionClipOpacity *= 1.0 - smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			}
			#pragma unroll_loop_end
			clipOpacity *= 1.0 - unionClipOpacity;
		#endif
		diffuseColor.a *= clipOpacity;
		if ( diffuseColor.a == 0.0 ) discard;
	#else
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			if ( dot( vClipPosition, plane.xyz ) > plane.w ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			bool clipped = true;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				clipped = ( dot( vClipPosition, plane.xyz ) > plane.w ) && clipped;
			}
			#pragma unroll_loop_end
			if ( clipped ) discard;
		#endif
	#endif
#endif`,clipping_planes_pars_fragment:`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
	uniform vec4 clippingPlanes[ NUM_CLIPPING_PLANES ];
#endif`,clipping_planes_pars_vertex:`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
#endif`,clipping_planes_vertex:`#if NUM_CLIPPING_PLANES > 0
	vClipPosition = - mvPosition.xyz;
#endif`,color_fragment:`#if defined( USE_COLOR_ALPHA )
	diffuseColor *= vColor;
#elif defined( USE_COLOR )
	diffuseColor.rgb *= vColor;
#endif`,color_pars_fragment:`#if defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#elif defined( USE_COLOR )
	varying vec3 vColor;
#endif`,color_pars_vertex:`#if defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	varying vec3 vColor;
#endif`,color_vertex:`#if defined( USE_COLOR_ALPHA )
	vColor = vec4( 1.0 );
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
	vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
	vColor.xyz *= instanceColor.xyz;
#endif
#ifdef USE_BATCHING_COLOR
	vec3 batchingColor = getBatchingColor( getIndirectIndex( gl_DrawID ) );
	vColor.xyz *= batchingColor.xyz;
#endif`,common:`#define PI 3.141592653589793
#define PI2 6.283185307179586
#define PI_HALF 1.5707963267948966
#define RECIPROCAL_PI 0.3183098861837907
#define RECIPROCAL_PI2 0.15915494309189535
#define EPSILON 1e-6
#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
#define whiteComplement( a ) ( 1.0 - saturate( a ) )
float pow2( const in float x ) { return x*x; }
vec3 pow2( const in vec3 x ) { return x*x; }
float pow3( const in float x ) { return x*x*x; }
float pow4( const in float x ) { float x2 = x*x; return x2*x2; }
float max3( const in vec3 v ) { return max( max( v.x, v.y ), v.z ); }
float average( const in vec3 v ) { return dot( v, vec3( 0.3333333 ) ); }
highp float rand( const in vec2 uv ) {
	const highp float a = 12.9898, b = 78.233, c = 43758.5453;
	highp float dt = dot( uv.xy, vec2( a,b ) ), sn = mod( dt, PI );
	return fract( sin( sn ) * c );
}
#ifdef HIGH_PRECISION
	float precisionSafeLength( vec3 v ) { return length( v ); }
#else
	float precisionSafeLength( vec3 v ) {
		float maxComponent = max3( abs( v ) );
		return length( v / maxComponent ) * maxComponent;
	}
#endif
struct IncidentLight {
	vec3 color;
	vec3 direction;
	bool visible;
};
struct ReflectedLight {
	vec3 directDiffuse;
	vec3 directSpecular;
	vec3 indirectDiffuse;
	vec3 indirectSpecular;
};
#ifdef USE_ALPHAHASH
	varying vec3 vPosition;
#endif
vec3 transformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );
}
vec3 inverseTransformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( vec4( dir, 0.0 ) * matrix ).xyz );
}
mat3 transposeMat3( const in mat3 m ) {
	mat3 tmp;
	tmp[ 0 ] = vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x );
	tmp[ 1 ] = vec3( m[ 0 ].y, m[ 1 ].y, m[ 2 ].y );
	tmp[ 2 ] = vec3( m[ 0 ].z, m[ 1 ].z, m[ 2 ].z );
	return tmp;
}
bool isPerspectiveMatrix( mat4 m ) {
	return m[ 2 ][ 3 ] == - 1.0;
}
vec2 equirectUv( in vec3 dir ) {
	float u = atan( dir.z, dir.x ) * RECIPROCAL_PI2 + 0.5;
	float v = asin( clamp( dir.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;
	return vec2( u, v );
}
vec3 BRDF_Lambert( const in vec3 diffuseColor ) {
	return RECIPROCAL_PI * diffuseColor;
}
vec3 F_Schlick( const in vec3 f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
}
float F_Schlick( const in float f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
} // validated`,cube_uv_reflection_fragment:`#ifdef ENVMAP_TYPE_CUBE_UV
	#define cubeUV_minMipLevel 4.0
	#define cubeUV_minTileSize 16.0
	float getFace( vec3 direction ) {
		vec3 absDirection = abs( direction );
		float face = - 1.0;
		if ( absDirection.x > absDirection.z ) {
			if ( absDirection.x > absDirection.y )
				face = direction.x > 0.0 ? 0.0 : 3.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		} else {
			if ( absDirection.z > absDirection.y )
				face = direction.z > 0.0 ? 2.0 : 5.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		}
		return face;
	}
	vec2 getUV( vec3 direction, float face ) {
		vec2 uv;
		if ( face == 0.0 ) {
			uv = vec2( direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 1.0 ) {
			uv = vec2( - direction.x, - direction.z ) / abs( direction.y );
		} else if ( face == 2.0 ) {
			uv = vec2( - direction.x, direction.y ) / abs( direction.z );
		} else if ( face == 3.0 ) {
			uv = vec2( - direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 4.0 ) {
			uv = vec2( - direction.x, direction.z ) / abs( direction.y );
		} else {
			uv = vec2( direction.x, direction.y ) / abs( direction.z );
		}
		return 0.5 * ( uv + 1.0 );
	}
	vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) {
		float face = getFace( direction );
		float filterInt = max( cubeUV_minMipLevel - mipInt, 0.0 );
		mipInt = max( mipInt, cubeUV_minMipLevel );
		float faceSize = exp2( mipInt );
		highp vec2 uv = getUV( direction, face ) * ( faceSize - 2.0 ) + 1.0;
		if ( face > 2.0 ) {
			uv.y += faceSize;
			face -= 3.0;
		}
		uv.x += face * faceSize;
		uv.x += filterInt * 3.0 * cubeUV_minTileSize;
		uv.y += 4.0 * ( exp2( CUBEUV_MAX_MIP ) - faceSize );
		uv.x *= CUBEUV_TEXEL_WIDTH;
		uv.y *= CUBEUV_TEXEL_HEIGHT;
		#ifdef texture2DGradEXT
			return texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) ).rgb;
		#else
			return texture2D( envMap, uv ).rgb;
		#endif
	}
	#define cubeUV_r0 1.0
	#define cubeUV_m0 - 2.0
	#define cubeUV_r1 0.8
	#define cubeUV_m1 - 1.0
	#define cubeUV_r4 0.4
	#define cubeUV_m4 2.0
	#define cubeUV_r5 0.305
	#define cubeUV_m5 3.0
	#define cubeUV_r6 0.21
	#define cubeUV_m6 4.0
	float roughnessToMip( float roughness ) {
		float mip = 0.0;
		if ( roughness >= cubeUV_r1 ) {
			mip = ( cubeUV_r0 - roughness ) * ( cubeUV_m1 - cubeUV_m0 ) / ( cubeUV_r0 - cubeUV_r1 ) + cubeUV_m0;
		} else if ( roughness >= cubeUV_r4 ) {
			mip = ( cubeUV_r1 - roughness ) * ( cubeUV_m4 - cubeUV_m1 ) / ( cubeUV_r1 - cubeUV_r4 ) + cubeUV_m1;
		} else if ( roughness >= cubeUV_r5 ) {
			mip = ( cubeUV_r4 - roughness ) * ( cubeUV_m5 - cubeUV_m4 ) / ( cubeUV_r4 - cubeUV_r5 ) + cubeUV_m4;
		} else if ( roughness >= cubeUV_r6 ) {
			mip = ( cubeUV_r5 - roughness ) * ( cubeUV_m6 - cubeUV_m5 ) / ( cubeUV_r5 - cubeUV_r6 ) + cubeUV_m5;
		} else {
			mip = - 2.0 * log2( 1.16 * roughness );		}
		return mip;
	}
	vec4 textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness ) {
		float mip = clamp( roughnessToMip( roughness ), cubeUV_m0, CUBEUV_MAX_MIP );
		float mipF = fract( mip );
		float mipInt = floor( mip );
		vec3 color0 = bilinearCubeUV( envMap, sampleDir, mipInt );
		if ( mipF == 0.0 ) {
			return vec4( color0, 1.0 );
		} else {
			vec3 color1 = bilinearCubeUV( envMap, sampleDir, mipInt + 1.0 );
			return vec4( mix( color0, color1, mipF ), 1.0 );
		}
	}
#endif`,defaultnormal_vertex:`vec3 transformedNormal = objectNormal;
#ifdef USE_TANGENT
	vec3 transformedTangent = objectTangent;
#endif
#ifdef USE_BATCHING
	mat3 bm = mat3( batchingMatrix );
	transformedNormal /= vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) );
	transformedNormal = bm * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = bm * transformedTangent;
	#endif
#endif
#ifdef USE_INSTANCING
	mat3 im = mat3( instanceMatrix );
	transformedNormal /= vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );
	transformedNormal = im * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = im * transformedTangent;
	#endif
#endif
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
	transformedNormal = - transformedNormal;
#endif
#ifdef USE_TANGENT
	transformedTangent = ( modelViewMatrix * vec4( transformedTangent, 0.0 ) ).xyz;
	#ifdef FLIP_SIDED
		transformedTangent = - transformedTangent;
	#endif
#endif`,displacementmap_pars_vertex:`#ifdef USE_DISPLACEMENTMAP
	uniform sampler2D displacementMap;
	uniform float displacementScale;
	uniform float displacementBias;
#endif`,displacementmap_vertex:`#ifdef USE_DISPLACEMENTMAP
	transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );
#endif`,emissivemap_fragment:`#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
	#ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
		emissiveColor = sRGBTransferEOTF( emissiveColor );
	#endif
	totalEmissiveRadiance *= emissiveColor.rgb;
#endif`,emissivemap_pars_fragment:`#ifdef USE_EMISSIVEMAP
	uniform sampler2D emissiveMap;
#endif`,colorspace_fragment:"gl_FragColor = linearToOutputTexel( gl_FragColor );",colorspace_pars_fragment:`vec4 LinearTransferOETF( in vec4 value ) {
	return value;
}
vec4 sRGBTransferEOTF( in vec4 value ) {
	return vec4( mix( pow( value.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), value.rgb * 0.0773993808, vec3( lessThanEqual( value.rgb, vec3( 0.04045 ) ) ) ), value.a );
}
vec4 sRGBTransferOETF( in vec4 value ) {
	return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );
}`,envmap_fragment:`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vec3 cameraToFrag;
		if ( isOrthographic ) {
			cameraToFrag = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToFrag = normalize( vWorldPosition - cameraPosition );
		}
		vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vec3 reflectVec = reflect( cameraToFrag, worldNormal );
		#else
			vec3 reflectVec = refract( cameraToFrag, worldNormal, refractionRatio );
		#endif
	#else
		vec3 reflectVec = vReflect;
	#endif
	#ifdef ENVMAP_TYPE_CUBE
		vec4 envColor = textureCube( envMap, envMapRotation * vec3( flipEnvMap * reflectVec.x, reflectVec.yz ) );
	#else
		vec4 envColor = vec4( 0.0 );
	#endif
	#ifdef ENVMAP_BLENDING_MULTIPLY
		outgoingLight = mix( outgoingLight, outgoingLight * envColor.xyz, specularStrength * reflectivity );
	#elif defined( ENVMAP_BLENDING_MIX )
		outgoingLight = mix( outgoingLight, envColor.xyz, specularStrength * reflectivity );
	#elif defined( ENVMAP_BLENDING_ADD )
		outgoingLight += envColor.xyz * specularStrength * reflectivity;
	#endif
#endif`,envmap_common_pars_fragment:`#ifdef USE_ENVMAP
	uniform float envMapIntensity;
	uniform float flipEnvMap;
	uniform mat3 envMapRotation;
	#ifdef ENVMAP_TYPE_CUBE
		uniform samplerCube envMap;
	#else
		uniform sampler2D envMap;
	#endif
	
#endif`,envmap_pars_fragment:`#ifdef USE_ENVMAP
	uniform float reflectivity;
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		varying vec3 vWorldPosition;
		uniform float refractionRatio;
	#else
		varying vec3 vReflect;
	#endif
#endif`,envmap_pars_vertex:`#ifdef USE_ENVMAP
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		
		varying vec3 vWorldPosition;
	#else
		varying vec3 vReflect;
		uniform float refractionRatio;
	#endif
#endif`,envmap_physical_pars_fragment:`#ifdef USE_ENVMAP
	vec3 getIBLIrradiance( const in vec3 normal ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );
			return PI * envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 reflectVec = reflect( - viewDir, normal );
			reflectVec = normalize( mix( reflectVec, normal, roughness * roughness) );
			reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
			return envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	#ifdef USE_ANISOTROPY
		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
			#ifdef ENVMAP_TYPE_CUBE_UV
				vec3 bentNormal = cross( bitangent, viewDir );
				bentNormal = normalize( cross( bentNormal, bitangent ) );
				bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
				return getIBLRadiance( viewDir, bentNormal, roughness );
			#else
				return vec3( 0.0 );
			#endif
		}
	#endif
#endif`,envmap_vertex:`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vWorldPosition = worldPosition.xyz;
	#else
		vec3 cameraToVertex;
		if ( isOrthographic ) {
			cameraToVertex = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToVertex = normalize( worldPosition.xyz - cameraPosition );
		}
		vec3 worldNormal = inverseTransformDirection( transformedNormal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vReflect = reflect( cameraToVertex, worldNormal );
		#else
			vReflect = refract( cameraToVertex, worldNormal, refractionRatio );
		#endif
	#endif
#endif`,fog_vertex:`#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
#endif`,fog_pars_vertex:`#ifdef USE_FOG
	varying float vFogDepth;
#endif`,fog_fragment:`#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`,fog_pars_fragment:`#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`,gradientmap_pars_fragment:`#ifdef USE_GRADIENTMAP
	uniform sampler2D gradientMap;
#endif
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float dotNL = dot( normal, lightDirection );
	vec2 coord = vec2( dotNL * 0.5 + 0.5, 0.0 );
	#ifdef USE_GRADIENTMAP
		return vec3( texture2D( gradientMap, coord ).r );
	#else
		vec2 fw = fwidth( coord ) * 0.5;
		return mix( vec3( 0.7 ), vec3( 1.0 ), smoothstep( 0.7 - fw.x, 0.7 + fw.x, coord.x ) );
	#endif
}`,lightmap_pars_fragment:`#ifdef USE_LIGHTMAP
	uniform sampler2D lightMap;
	uniform float lightMapIntensity;
#endif`,lights_lambert_fragment:`LambertMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularStrength = specularStrength;`,lights_lambert_pars_fragment:`varying vec3 vViewPosition;
struct LambertMaterial {
	vec3 diffuseColor;
	float specularStrength;
};
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Lambert
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert`,lights_pars_begin:`uniform bool receiveShadow;
uniform vec3 ambientLightColor;
#if defined( USE_LIGHT_PROBES )
	uniform vec3 lightProbe[ 9 ];
#endif
vec3 shGetIrradianceAt( in vec3 normal, in vec3 shCoefficients[ 9 ] ) {
	float x = normal.x, y = normal.y, z = normal.z;
	vec3 result = shCoefficients[ 0 ] * 0.886227;
	result += shCoefficients[ 1 ] * 2.0 * 0.511664 * y;
	result += shCoefficients[ 2 ] * 2.0 * 0.511664 * z;
	result += shCoefficients[ 3 ] * 2.0 * 0.511664 * x;
	result += shCoefficients[ 4 ] * 2.0 * 0.429043 * x * y;
	result += shCoefficients[ 5 ] * 2.0 * 0.429043 * y * z;
	result += shCoefficients[ 6 ] * ( 0.743125 * z * z - 0.247708 );
	result += shCoefficients[ 7 ] * 2.0 * 0.429043 * x * z;
	result += shCoefficients[ 8 ] * 0.429043 * ( x * x - y * y );
	return result;
}
vec3 getLightProbeIrradiance( const in vec3 lightProbe[ 9 ], const in vec3 normal ) {
	vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
	vec3 irradiance = shGetIrradianceAt( worldNormal, lightProbe );
	return irradiance;
}
vec3 getAmbientLightIrradiance( const in vec3 ambientLightColor ) {
	vec3 irradiance = ambientLightColor;
	return irradiance;
}
float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
	float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );
	if ( cutoffDistance > 0.0 ) {
		distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );
	}
	return distanceFalloff;
}
float getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {
	return smoothstep( coneCosine, penumbraCosine, angleCosine );
}
#if NUM_DIR_LIGHTS > 0
	struct DirectionalLight {
		vec3 direction;
		vec3 color;
	};
	uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
	void getDirectionalLightInfo( const in DirectionalLight directionalLight, out IncidentLight light ) {
		light.color = directionalLight.color;
		light.direction = directionalLight.direction;
		light.visible = true;
	}
#endif
#if NUM_POINT_LIGHTS > 0
	struct PointLight {
		vec3 position;
		vec3 color;
		float distance;
		float decay;
	};
	uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
	void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = pointLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float lightDistance = length( lVector );
		light.color = pointLight.color;
		light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );
		light.visible = ( light.color != vec3( 0.0 ) );
	}
#endif
#if NUM_SPOT_LIGHTS > 0
	struct SpotLight {
		vec3 position;
		vec3 direction;
		vec3 color;
		float distance;
		float decay;
		float coneCos;
		float penumbraCos;
	};
	uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
	void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = spotLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float angleCos = dot( light.direction, spotLight.direction );
		float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );
		if ( spotAttenuation > 0.0 ) {
			float lightDistance = length( lVector );
			light.color = spotLight.color * spotAttenuation;
			light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
			light.visible = ( light.color != vec3( 0.0 ) );
		} else {
			light.color = vec3( 0.0 );
			light.visible = false;
		}
	}
#endif
#if NUM_RECT_AREA_LIGHTS > 0
	struct RectAreaLight {
		vec3 color;
		vec3 position;
		vec3 halfWidth;
		vec3 halfHeight;
	};
	uniform sampler2D ltc_1;	uniform sampler2D ltc_2;
	uniform RectAreaLight rectAreaLights[ NUM_RECT_AREA_LIGHTS ];
#endif
#if NUM_HEMI_LIGHTS > 0
	struct HemisphereLight {
		vec3 direction;
		vec3 skyColor;
		vec3 groundColor;
	};
	uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];
	vec3 getHemisphereLightIrradiance( const in HemisphereLight hemiLight, const in vec3 normal ) {
		float dotNL = dot( normal, hemiLight.direction );
		float hemiDiffuseWeight = 0.5 * dotNL + 0.5;
		vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );
		return irradiance;
	}
#endif`,lights_toon_fragment:`ToonMaterial material;
material.diffuseColor = diffuseColor.rgb;`,lights_toon_pars_fragment:`varying vec3 vViewPosition;
struct ToonMaterial {
	vec3 diffuseColor;
};
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Toon
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Toon`,lights_phong_fragment:`BlinnPhongMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularColor = specular;
material.specularShininess = shininess;
material.specularStrength = specularStrength;`,lights_phong_pars_fragment:`varying vec3 vViewPosition;
struct BlinnPhongMaterial {
	vec3 diffuseColor;
	vec3 specularColor;
	float specularShininess;
	float specularStrength;
};
void RE_Direct_BlinnPhong( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
	reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
}
void RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_BlinnPhong
#define RE_IndirectDiffuse		RE_IndirectDiffuse_BlinnPhong`,lights_physical_fragment:`PhysicalMaterial material;
material.diffuseColor = diffuseColor.rgb * ( 1.0 - metalnessFactor );
vec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );
float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );
material.roughness = max( roughnessFactor, 0.0525 );material.roughness += geometryRoughness;
material.roughness = min( material.roughness, 1.0 );
#ifdef IOR
	material.ior = ior;
	#ifdef USE_SPECULAR
		float specularIntensityFactor = specularIntensity;
		vec3 specularColorFactor = specularColor;
		#ifdef USE_SPECULAR_COLORMAP
			specularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;
		#endif
		#ifdef USE_SPECULAR_INTENSITYMAP
			specularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;
		#endif
		material.specularF90 = mix( specularIntensityFactor, 1.0, metalnessFactor );
	#else
		float specularIntensityFactor = 1.0;
		vec3 specularColorFactor = vec3( 1.0 );
		material.specularF90 = 1.0;
	#endif
	material.specularColor = mix( min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * specularColorFactor, vec3( 1.0 ) ) * specularIntensityFactor, diffuseColor.rgb, metalnessFactor );
#else
	material.specularColor = mix( vec3( 0.04 ), diffuseColor.rgb, metalnessFactor );
	material.specularF90 = 1.0;
#endif
#ifdef USE_CLEARCOAT
	material.clearcoat = clearcoat;
	material.clearcoatRoughness = clearcoatRoughness;
	material.clearcoatF0 = vec3( 0.04 );
	material.clearcoatF90 = 1.0;
	#ifdef USE_CLEARCOATMAP
		material.clearcoat *= texture2D( clearcoatMap, vClearcoatMapUv ).x;
	#endif
	#ifdef USE_CLEARCOAT_ROUGHNESSMAP
		material.clearcoatRoughness *= texture2D( clearcoatRoughnessMap, vClearcoatRoughnessMapUv ).y;
	#endif
	material.clearcoat = saturate( material.clearcoat );	material.clearcoatRoughness = max( material.clearcoatRoughness, 0.0525 );
	material.clearcoatRoughness += geometryRoughness;
	material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );
#endif
#ifdef USE_DISPERSION
	material.dispersion = dispersion;
#endif
#ifdef USE_IRIDESCENCE
	material.iridescence = iridescence;
	material.iridescenceIOR = iridescenceIOR;
	#ifdef USE_IRIDESCENCEMAP
		material.iridescence *= texture2D( iridescenceMap, vIridescenceMapUv ).r;
	#endif
	#ifdef USE_IRIDESCENCE_THICKNESSMAP
		material.iridescenceThickness = (iridescenceThicknessMaximum - iridescenceThicknessMinimum) * texture2D( iridescenceThicknessMap, vIridescenceThicknessMapUv ).g + iridescenceThicknessMinimum;
	#else
		material.iridescenceThickness = iridescenceThicknessMaximum;
	#endif
#endif
#ifdef USE_SHEEN
	material.sheenColor = sheenColor;
	#ifdef USE_SHEEN_COLORMAP
		material.sheenColor *= texture2D( sheenColorMap, vSheenColorMapUv ).rgb;
	#endif
	material.sheenRoughness = clamp( sheenRoughness, 0.07, 1.0 );
	#ifdef USE_SHEEN_ROUGHNESSMAP
		material.sheenRoughness *= texture2D( sheenRoughnessMap, vSheenRoughnessMapUv ).a;
	#endif
#endif
#ifdef USE_ANISOTROPY
	#ifdef USE_ANISOTROPYMAP
		mat2 anisotropyMat = mat2( anisotropyVector.x, anisotropyVector.y, - anisotropyVector.y, anisotropyVector.x );
		vec3 anisotropyPolar = texture2D( anisotropyMap, vAnisotropyMapUv ).rgb;
		vec2 anisotropyV = anisotropyMat * normalize( 2.0 * anisotropyPolar.rg - vec2( 1.0 ) ) * anisotropyPolar.b;
	#else
		vec2 anisotropyV = anisotropyVector;
	#endif
	material.anisotropy = length( anisotropyV );
	if( material.anisotropy == 0.0 ) {
		anisotropyV = vec2( 1.0, 0.0 );
	} else {
		anisotropyV /= material.anisotropy;
		material.anisotropy = saturate( material.anisotropy );
	}
	material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
	material.anisotropyT = tbn[ 0 ] * anisotropyV.x + tbn[ 1 ] * anisotropyV.y;
	material.anisotropyB = tbn[ 1 ] * anisotropyV.x - tbn[ 0 ] * anisotropyV.y;
#endif`,lights_physical_pars_fragment:`struct PhysicalMaterial {
	vec3 diffuseColor;
	float roughness;
	vec3 specularColor;
	float specularF90;
	float dispersion;
	#ifdef USE_CLEARCOAT
		float clearcoat;
		float clearcoatRoughness;
		vec3 clearcoatF0;
		float clearcoatF90;
	#endif
	#ifdef USE_IRIDESCENCE
		float iridescence;
		float iridescenceIOR;
		float iridescenceThickness;
		vec3 iridescenceFresnel;
		vec3 iridescenceF0;
	#endif
	#ifdef USE_SHEEN
		vec3 sheenColor;
		float sheenRoughness;
	#endif
	#ifdef IOR
		float ior;
	#endif
	#ifdef USE_TRANSMISSION
		float transmission;
		float transmissionAlpha;
		float thickness;
		float attenuationDistance;
		vec3 attenuationColor;
	#endif
	#ifdef USE_ANISOTROPY
		float anisotropy;
		float alphaT;
		vec3 anisotropyT;
		vec3 anisotropyB;
	#endif
};
vec3 clearcoatSpecularDirect = vec3( 0.0 );
vec3 clearcoatSpecularIndirect = vec3( 0.0 );
vec3 sheenSpecularDirect = vec3( 0.0 );
vec3 sheenSpecularIndirect = vec3(0.0 );
vec3 Schlick_to_F0( const in vec3 f, const in float f90, const in float dotVH ) {
    float x = clamp( 1.0 - dotVH, 0.0, 1.0 );
    float x2 = x * x;
    float x5 = clamp( x * x2 * x2, 0.0, 0.9999 );
    return ( f - vec3( f90 ) * x5 ) / ( 1.0 - x5 );
}
float V_GGX_SmithCorrelated( const in float alpha, const in float dotNL, const in float dotNV ) {
	float a2 = pow2( alpha );
	float gv = dotNL * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNV ) );
	float gl = dotNV * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNL ) );
	return 0.5 / max( gv + gl, EPSILON );
}
float D_GGX( const in float alpha, const in float dotNH ) {
	float a2 = pow2( alpha );
	float denom = pow2( dotNH ) * ( a2 - 1.0 ) + 1.0;
	return RECIPROCAL_PI * a2 / pow2( denom );
}
#ifdef USE_ANISOTROPY
	float V_GGX_SmithCorrelated_Anisotropic( const in float alphaT, const in float alphaB, const in float dotTV, const in float dotBV, const in float dotTL, const in float dotBL, const in float dotNV, const in float dotNL ) {
		float gv = dotNL * length( vec3( alphaT * dotTV, alphaB * dotBV, dotNV ) );
		float gl = dotNV * length( vec3( alphaT * dotTL, alphaB * dotBL, dotNL ) );
		float v = 0.5 / ( gv + gl );
		return saturate(v);
	}
	float D_GGX_Anisotropic( const in float alphaT, const in float alphaB, const in float dotNH, const in float dotTH, const in float dotBH ) {
		float a2 = alphaT * alphaB;
		highp vec3 v = vec3( alphaB * dotTH, alphaT * dotBH, a2 * dotNH );
		highp float v2 = dot( v, v );
		float w2 = a2 / v2;
		return RECIPROCAL_PI * a2 * pow2 ( w2 );
	}
#endif
#ifdef USE_CLEARCOAT
	vec3 BRDF_GGX_Clearcoat( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {
		vec3 f0 = material.clearcoatF0;
		float f90 = material.clearcoatF90;
		float roughness = material.clearcoatRoughness;
		float alpha = pow2( roughness );
		vec3 halfDir = normalize( lightDir + viewDir );
		float dotNL = saturate( dot( normal, lightDir ) );
		float dotNV = saturate( dot( normal, viewDir ) );
		float dotNH = saturate( dot( normal, halfDir ) );
		float dotVH = saturate( dot( viewDir, halfDir ) );
		vec3 F = F_Schlick( f0, f90, dotVH );
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
		return F * ( V * D );
	}
#endif
vec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
	vec3 f0 = material.specularColor;
	float f90 = material.specularF90;
	float roughness = material.roughness;
	float alpha = pow2( roughness );
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( f0, f90, dotVH );
	#ifdef USE_IRIDESCENCE
		F = mix( F, material.iridescenceFresnel, material.iridescence );
	#endif
	#ifdef USE_ANISOTROPY
		float dotTL = dot( material.anisotropyT, lightDir );
		float dotTV = dot( material.anisotropyT, viewDir );
		float dotTH = dot( material.anisotropyT, halfDir );
		float dotBL = dot( material.anisotropyB, lightDir );
		float dotBV = dot( material.anisotropyB, viewDir );
		float dotBH = dot( material.anisotropyB, halfDir );
		float V = V_GGX_SmithCorrelated_Anisotropic( material.alphaT, alpha, dotTV, dotBV, dotTL, dotBL, dotNV, dotNL );
		float D = D_GGX_Anisotropic( material.alphaT, alpha, dotNH, dotTH, dotBH );
	#else
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
	#endif
	return F * ( V * D );
}
vec2 LTC_Uv( const in vec3 N, const in vec3 V, const in float roughness ) {
	const float LUT_SIZE = 64.0;
	const float LUT_SCALE = ( LUT_SIZE - 1.0 ) / LUT_SIZE;
	const float LUT_BIAS = 0.5 / LUT_SIZE;
	float dotNV = saturate( dot( N, V ) );
	vec2 uv = vec2( roughness, sqrt( 1.0 - dotNV ) );
	uv = uv * LUT_SCALE + LUT_BIAS;
	return uv;
}
float LTC_ClippedSphereFormFactor( const in vec3 f ) {
	float l = length( f );
	return max( ( l * l + f.z ) / ( l + 1.0 ), 0.0 );
}
vec3 LTC_EdgeVectorFormFactor( const in vec3 v1, const in vec3 v2 ) {
	float x = dot( v1, v2 );
	float y = abs( x );
	float a = 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y;
	float b = 3.4175940 + ( 4.1616724 + y ) * y;
	float v = a / b;
	float theta_sintheta = ( x > 0.0 ) ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v;
	return cross( v1, v2 ) * theta_sintheta;
}
vec3 LTC_Evaluate( const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[ 4 ] ) {
	vec3 v1 = rectCoords[ 1 ] - rectCoords[ 0 ];
	vec3 v2 = rectCoords[ 3 ] - rectCoords[ 0 ];
	vec3 lightNormal = cross( v1, v2 );
	if( dot( lightNormal, P - rectCoords[ 0 ] ) < 0.0 ) return vec3( 0.0 );
	vec3 T1, T2;
	T1 = normalize( V - N * dot( V, N ) );
	T2 = - cross( N, T1 );
	mat3 mat = mInv * transposeMat3( mat3( T1, T2, N ) );
	vec3 coords[ 4 ];
	coords[ 0 ] = mat * ( rectCoords[ 0 ] - P );
	coords[ 1 ] = mat * ( rectCoords[ 1 ] - P );
	coords[ 2 ] = mat * ( rectCoords[ 2 ] - P );
	coords[ 3 ] = mat * ( rectCoords[ 3 ] - P );
	coords[ 0 ] = normalize( coords[ 0 ] );
	coords[ 1 ] = normalize( coords[ 1 ] );
	coords[ 2 ] = normalize( coords[ 2 ] );
	coords[ 3 ] = normalize( coords[ 3 ] );
	vec3 vectorFormFactor = vec3( 0.0 );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 0 ], coords[ 1 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 1 ], coords[ 2 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 2 ], coords[ 3 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 3 ], coords[ 0 ] );
	float result = LTC_ClippedSphereFormFactor( vectorFormFactor );
	return vec3( result );
}
#if defined( USE_SHEEN )
float D_Charlie( float roughness, float dotNH ) {
	float alpha = pow2( roughness );
	float invAlpha = 1.0 / alpha;
	float cos2h = dotNH * dotNH;
	float sin2h = max( 1.0 - cos2h, 0.0078125 );
	return ( 2.0 + invAlpha ) * pow( sin2h, invAlpha * 0.5 ) / ( 2.0 * PI );
}
float V_Neubelt( float dotNV, float dotNL ) {
	return saturate( 1.0 / ( 4.0 * ( dotNL + dotNV - dotNL * dotNV ) ) );
}
vec3 BRDF_Sheen( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, vec3 sheenColor, const in float sheenRoughness ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float D = D_Charlie( sheenRoughness, dotNH );
	float V = V_Neubelt( dotNV, dotNL );
	return sheenColor * ( D * V );
}
#endif
float IBLSheenBRDF( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	float r2 = roughness * roughness;
	float a = roughness < 0.25 ? -339.2 * r2 + 161.4 * roughness - 25.9 : -8.48 * r2 + 14.3 * roughness - 9.95;
	float b = roughness < 0.25 ? 44.0 * r2 - 23.7 * roughness + 3.26 : 1.97 * r2 - 3.27 * roughness + 0.72;
	float DG = exp( a * dotNV + b ) + ( roughness < 0.25 ? 0.0 : 0.1 * ( roughness - 0.25 ) );
	return saturate( DG * RECIPROCAL_PI );
}
vec2 DFGApprox( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	const vec4 c0 = vec4( - 1, - 0.0275, - 0.572, 0.022 );
	const vec4 c1 = vec4( 1, 0.0425, 1.04, - 0.04 );
	vec4 r = roughness * c0 + c1;
	float a004 = min( r.x * r.x, exp2( - 9.28 * dotNV ) ) * r.x + r.y;
	vec2 fab = vec2( - 1.04, 1.04 ) * a004 + r.zw;
	return fab;
}
vec3 EnvironmentBRDF( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness ) {
	vec2 fab = DFGApprox( normal, viewDir, roughness );
	return specularColor * fab.x + specularF90 * fab.y;
}
#ifdef USE_IRIDESCENCE
void computeMultiscatteringIridescence( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float iridescence, const in vec3 iridescenceF0, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#else
void computeMultiscattering( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#endif
	vec2 fab = DFGApprox( normal, viewDir, roughness );
	#ifdef USE_IRIDESCENCE
		vec3 Fr = mix( specularColor, iridescenceF0, iridescence );
	#else
		vec3 Fr = specularColor;
	#endif
	vec3 FssEss = Fr * fab.x + specularF90 * fab.y;
	float Ess = fab.x + fab.y;
	float Ems = 1.0 - Ess;
	vec3 Favg = Fr + ( 1.0 - Fr ) * 0.047619;	vec3 Fms = FssEss * Favg / ( 1.0 - Ems * Favg );
	singleScatter += FssEss;
	multiScatter += Fms * Ems;
}
#if NUM_RECT_AREA_LIGHTS > 0
	void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
		vec3 normal = geometryNormal;
		vec3 viewDir = geometryViewDir;
		vec3 position = geometryPosition;
		vec3 lightPos = rectAreaLight.position;
		vec3 halfWidth = rectAreaLight.halfWidth;
		vec3 halfHeight = rectAreaLight.halfHeight;
		vec3 lightColor = rectAreaLight.color;
		float roughness = material.roughness;
		vec3 rectCoords[ 4 ];
		rectCoords[ 0 ] = lightPos + halfWidth - halfHeight;		rectCoords[ 1 ] = lightPos - halfWidth - halfHeight;
		rectCoords[ 2 ] = lightPos - halfWidth + halfHeight;
		rectCoords[ 3 ] = lightPos + halfWidth + halfHeight;
		vec2 uv = LTC_Uv( normal, viewDir, roughness );
		vec4 t1 = texture2D( ltc_1, uv );
		vec4 t2 = texture2D( ltc_2, uv );
		mat3 mInv = mat3(
			vec3( t1.x, 0, t1.y ),
			vec3(    0, 1,    0 ),
			vec3( t1.z, 0, t1.w )
		);
		vec3 fresnel = ( material.specularColor * t2.x + ( vec3( 1.0 ) - material.specularColor ) * t2.y );
		reflectedLight.directSpecular += lightColor * fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords );
		reflectedLight.directDiffuse += lightColor * material.diffuseColor * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords );
	}
#endif
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	#ifdef USE_CLEARCOAT
		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );
		vec3 ccIrradiance = dotNLcc * directLight.color;
		clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
	#endif
	reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
	#ifdef USE_CLEARCOAT
		clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
	#endif
	vec3 singleScattering = vec3( 0.0 );
	vec3 multiScattering = vec3( 0.0 );
	vec3 cosineWeightedIrradiance = irradiance * RECIPROCAL_PI;
	#ifdef USE_IRIDESCENCE
		computeMultiscatteringIridescence( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.iridescence, material.iridescenceFresnel, material.roughness, singleScattering, multiScattering );
	#else
		computeMultiscattering( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness, singleScattering, multiScattering );
	#endif
	vec3 totalScattering = singleScattering + multiScattering;
	vec3 diffuse = material.diffuseColor * ( 1.0 - max( max( totalScattering.r, totalScattering.g ), totalScattering.b ) );
	reflectedLight.indirectSpecular += radiance * singleScattering;
	reflectedLight.indirectSpecular += multiScattering * cosineWeightedIrradiance;
	reflectedLight.indirectDiffuse += diffuse * cosineWeightedIrradiance;
}
#define RE_Direct				RE_Direct_Physical
#define RE_Direct_RectArea		RE_Direct_RectArea_Physical
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Physical
#define RE_IndirectSpecular		RE_IndirectSpecular_Physical
float computeSpecularOcclusion( const in float dotNV, const in float ambientOcclusion, const in float roughness ) {
	return saturate( pow( dotNV + ambientOcclusion, exp2( - 16.0 * roughness - 1.0 ) ) - 1.0 + ambientOcclusion );
}`,lights_fragment_begin:`
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
	geometryClearcoatNormal = clearcoatNormal;
#endif
#ifdef USE_IRIDESCENCE
	float dotNVi = saturate( dot( normal, geometryViewDir ) );
	if ( material.iridescenceThickness == 0.0 ) {
		material.iridescence = 0.0;
	} else {
		material.iridescence = saturate( material.iridescence );
	}
	if ( material.iridescence > 0.0 ) {
		material.iridescenceFresnel = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );
		material.iridescenceF0 = Schlick_to_F0( material.iridescenceFresnel, 1.0, dotNVi );
	}
#endif
IncidentLight directLight;
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
	SpotLight spotLight;
	vec4 spotColor;
	vec3 spotLightCoord;
	bool inSpotLightMap;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		spotLight = spotLights[ i ];
		getSpotLightInfo( spotLight, geometryPosition, directLight );
		#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
		#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
		#else
		#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#endif
		#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
			spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
			inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
			spotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
		#endif
		#undef SPOT_LIGHT_MAP_INDEX
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		spotLightShadow = spotLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )
	RectAreaLight rectAreaLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {
		rectAreaLight = rectAreaLights[ i ];
		RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if defined( RE_IndirectDiffuse )
	vec3 iblIrradiance = vec3( 0.0 );
	vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if defined( USE_LIGHT_PROBES )
		irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );
	#endif
	#if ( NUM_HEMI_LIGHTS > 0 )
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
		}
		#pragma unroll_loop_end
	#endif
#endif
#if defined( RE_IndirectSpecular )
	vec3 radiance = vec3( 0.0 );
	vec3 clearcoatRadiance = vec3( 0.0 );
#endif`,lights_fragment_maps:`#if defined( RE_IndirectDiffuse )
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;
		irradiance += lightMapIrradiance;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
		iblIrradiance += getIBLIrradiance( geometryNormal );
	#endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	#ifdef USE_ANISOTROPY
		radiance += getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
	#else
		radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
	#endif
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
	#endif
#endif`,lights_fragment_end:`#if defined( RE_IndirectDiffuse )
	RE_IndirectDiffuse( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#if defined( RE_IndirectSpecular )
	RE_IndirectSpecular( radiance, iblIrradiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`,logdepthbuf_fragment:`#if defined( USE_LOGDEPTHBUF )
	gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;
#endif`,logdepthbuf_pars_fragment:`#if defined( USE_LOGDEPTHBUF )
	uniform float logDepthBufFC;
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,logdepthbuf_pars_vertex:`#ifdef USE_LOGDEPTHBUF
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,logdepthbuf_vertex:`#ifdef USE_LOGDEPTHBUF
	vFragDepth = 1.0 + gl_Position.w;
	vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );
#endif`,map_fragment:`#ifdef USE_MAP
	vec4 sampledDiffuseColor = texture2D( map, vMapUv );
	#ifdef DECODE_VIDEO_TEXTURE
		sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
	#endif
	diffuseColor *= sampledDiffuseColor;
#endif`,map_pars_fragment:`#ifdef USE_MAP
	uniform sampler2D map;
#endif`,map_particle_fragment:`#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
	#if defined( USE_POINTS_UV )
		vec2 uv = vUv;
	#else
		vec2 uv = ( uvTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1 ) ).xy;
	#endif
#endif
#ifdef USE_MAP
	diffuseColor *= texture2D( map, uv );
#endif
#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, uv ).g;
#endif`,map_particle_pars_fragment:`#if defined( USE_POINTS_UV )
	varying vec2 vUv;
#else
	#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
		uniform mat3 uvTransform;
	#endif
#endif
#ifdef USE_MAP
	uniform sampler2D map;
#endif
#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,metalnessmap_fragment:`float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
	vec4 texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );
	metalnessFactor *= texelMetalness.b;
#endif`,metalnessmap_pars_fragment:`#ifdef USE_METALNESSMAP
	uniform sampler2D metalnessMap;
#endif`,morphinstance_vertex:`#ifdef USE_INSTANCING_MORPH
	float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	float morphTargetBaseInfluence = texelFetch( morphTexture, ivec2( 0, gl_InstanceID ), 0 ).r;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		morphTargetInfluences[i] =  texelFetch( morphTexture, ivec2( i + 1, gl_InstanceID ), 0 ).r;
	}
#endif`,morphcolor_vertex:`#if defined( USE_MORPHCOLORS )
	vColor *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		#if defined( USE_COLOR_ALPHA )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ) * morphTargetInfluences[ i ];
		#elif defined( USE_COLOR )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ).rgb * morphTargetInfluences[ i ];
		#endif
	}
#endif`,morphnormal_vertex:`#ifdef USE_MORPHNORMALS
	objectNormal *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) objectNormal += getMorph( gl_VertexID, i, 1 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,morphtarget_pars_vertex:`#ifdef USE_MORPHTARGETS
	#ifndef USE_INSTANCING_MORPH
		uniform float morphTargetBaseInfluence;
		uniform float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	#endif
	uniform sampler2DArray morphTargetsTexture;
	uniform ivec2 morphTargetsTextureSize;
	vec4 getMorph( const in int vertexIndex, const in int morphTargetIndex, const in int offset ) {
		int texelIndex = vertexIndex * MORPHTARGETS_TEXTURE_STRIDE + offset;
		int y = texelIndex / morphTargetsTextureSize.x;
		int x = texelIndex - y * morphTargetsTextureSize.x;
		ivec3 morphUV = ivec3( x, y, morphTargetIndex );
		return texelFetch( morphTargetsTexture, morphUV, 0 );
	}
#endif`,morphtarget_vertex:`#ifdef USE_MORPHTARGETS
	transformed *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) transformed += getMorph( gl_VertexID, i, 0 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,normal_fragment_begin:`float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
#ifdef FLAT_SHADED
	vec3 fdx = dFdx( vViewPosition );
	vec3 fdy = dFdy( vViewPosition );
	vec3 normal = normalize( cross( fdx, fdy ) );
#else
	vec3 normal = normalize( vNormal );
	#ifdef DOUBLE_SIDED
		normal *= faceDirection;
	#endif
#endif
#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )
	#ifdef USE_TANGENT
		mat3 tbn = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn = getTangentFrame( - vViewPosition, normal,
		#if defined( USE_NORMALMAP )
			vNormalMapUv
		#elif defined( USE_CLEARCOAT_NORMALMAP )
			vClearcoatNormalMapUv
		#else
			vUv
		#endif
		);
	#endif
	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
		tbn[0] *= faceDirection;
		tbn[1] *= faceDirection;
	#endif
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	#ifdef USE_TANGENT
		mat3 tbn2 = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn2 = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );
	#endif
	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
		tbn2[0] *= faceDirection;
		tbn2[1] *= faceDirection;
	#endif
#endif
vec3 nonPerturbedNormal = normal;`,normal_fragment_maps:`#ifdef USE_NORMALMAP_OBJECTSPACE
	normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#ifdef FLIP_SIDED
		normal = - normal;
	#endif
	#ifdef DOUBLE_SIDED
		normal = normal * faceDirection;
	#endif
	normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	mapN.xy *= normalScale;
	normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
	normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`,normal_pars_fragment:`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,normal_pars_vertex:`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,normal_vertex:`#ifndef FLAT_SHADED
	vNormal = normalize( transformedNormal );
	#ifdef USE_TANGENT
		vTangent = normalize( transformedTangent );
		vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );
	#endif
#endif`,normalmap_pars_fragment:`#ifdef USE_NORMALMAP
	uniform sampler2D normalMap;
	uniform vec2 normalScale;
#endif
#ifdef USE_NORMALMAP_OBJECTSPACE
	uniform mat3 normalMatrix;
#endif
#if ! defined ( USE_TANGENT ) && ( defined ( USE_NORMALMAP_TANGENTSPACE ) || defined ( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY ) )
	mat3 getTangentFrame( vec3 eye_pos, vec3 surf_norm, vec2 uv ) {
		vec3 q0 = dFdx( eye_pos.xyz );
		vec3 q1 = dFdy( eye_pos.xyz );
		vec2 st0 = dFdx( uv.st );
		vec2 st1 = dFdy( uv.st );
		vec3 N = surf_norm;
		vec3 q1perp = cross( q1, N );
		vec3 q0perp = cross( N, q0 );
		vec3 T = q1perp * st0.x + q0perp * st1.x;
		vec3 B = q1perp * st0.y + q0perp * st1.y;
		float det = max( dot( T, T ), dot( B, B ) );
		float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
		return mat3( T * scale, B * scale, N );
	}
#endif`,clearcoat_normal_fragment_begin:`#ifdef USE_CLEARCOAT
	vec3 clearcoatNormal = nonPerturbedNormal;
#endif`,clearcoat_normal_fragment_maps:`#ifdef USE_CLEARCOAT_NORMALMAP
	vec3 clearcoatMapN = texture2D( clearcoatNormalMap, vClearcoatNormalMapUv ).xyz * 2.0 - 1.0;
	clearcoatMapN.xy *= clearcoatNormalScale;
	clearcoatNormal = normalize( tbn2 * clearcoatMapN );
#endif`,clearcoat_pars_fragment:`#ifdef USE_CLEARCOATMAP
	uniform sampler2D clearcoatMap;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform sampler2D clearcoatNormalMap;
	uniform vec2 clearcoatNormalScale;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform sampler2D clearcoatRoughnessMap;
#endif`,iridescence_pars_fragment:`#ifdef USE_IRIDESCENCEMAP
	uniform sampler2D iridescenceMap;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform sampler2D iridescenceThicknessMap;
#endif`,opaque_fragment:`#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`,packing:`vec3 packNormalToRGB( const in vec3 normal ) {
	return normalize( normal ) * 0.5 + 0.5;
}
vec3 unpackRGBToNormal( const in vec3 rgb ) {
	return 2.0 * rgb.xyz - 1.0;
}
const float PackUpscale = 256. / 255.;const float UnpackDownscale = 255. / 256.;const float ShiftRight8 = 1. / 256.;
const float Inv255 = 1. / 255.;
const vec4 PackFactors = vec4( 1.0, 256.0, 256.0 * 256.0, 256.0 * 256.0 * 256.0 );
const vec2 UnpackFactors2 = vec2( UnpackDownscale, 1.0 / PackFactors.g );
const vec3 UnpackFactors3 = vec3( UnpackDownscale / PackFactors.rg, 1.0 / PackFactors.b );
const vec4 UnpackFactors4 = vec4( UnpackDownscale / PackFactors.rgb, 1.0 / PackFactors.a );
vec4 packDepthToRGBA( const in float v ) {
	if( v <= 0.0 )
		return vec4( 0., 0., 0., 0. );
	if( v >= 1.0 )
		return vec4( 1., 1., 1., 1. );
	float vuf;
	float af = modf( v * PackFactors.a, vuf );
	float bf = modf( vuf * ShiftRight8, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec4( vuf * Inv255, gf * PackUpscale, bf * PackUpscale, af );
}
vec3 packDepthToRGB( const in float v ) {
	if( v <= 0.0 )
		return vec3( 0., 0., 0. );
	if( v >= 1.0 )
		return vec3( 1., 1., 1. );
	float vuf;
	float bf = modf( v * PackFactors.b, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec3( vuf * Inv255, gf * PackUpscale, bf );
}
vec2 packDepthToRG( const in float v ) {
	if( v <= 0.0 )
		return vec2( 0., 0. );
	if( v >= 1.0 )
		return vec2( 1., 1. );
	float vuf;
	float gf = modf( v * 256., vuf );
	return vec2( vuf * Inv255, gf );
}
float unpackRGBAToDepth( const in vec4 v ) {
	return dot( v, UnpackFactors4 );
}
float unpackRGBToDepth( const in vec3 v ) {
	return dot( v, UnpackFactors3 );
}
float unpackRGToDepth( const in vec2 v ) {
	return v.r * UnpackFactors2.r + v.g * UnpackFactors2.g;
}
vec4 pack2HalfToRGBA( const in vec2 v ) {
	vec4 r = vec4( v.x, fract( v.x * 255.0 ), v.y, fract( v.y * 255.0 ) );
	return vec4( r.x - r.y / 255.0, r.y, r.z - r.w / 255.0, r.w );
}
vec2 unpackRGBATo2Half( const in vec4 v ) {
	return vec2( v.x + ( v.y / 255.0 ), v.z + ( v.w / 255.0 ) );
}
float viewZToOrthographicDepth( const in float viewZ, const in float near, const in float far ) {
	return ( viewZ + near ) / ( near - far );
}
float orthographicDepthToViewZ( const in float depth, const in float near, const in float far ) {
	return depth * ( near - far ) - near;
}
float viewZToPerspectiveDepth( const in float viewZ, const in float near, const in float far ) {
	return ( ( near + viewZ ) * far ) / ( ( far - near ) * viewZ );
}
float perspectiveDepthToViewZ( const in float depth, const in float near, const in float far ) {
	return ( near * far ) / ( ( far - near ) * depth - far );
}`,premultiplied_alpha_fragment:`#ifdef PREMULTIPLIED_ALPHA
	gl_FragColor.rgb *= gl_FragColor.a;
#endif`,project_vertex:`vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,dithering_fragment:`#ifdef DITHERING
	gl_FragColor.rgb = dithering( gl_FragColor.rgb );
#endif`,dithering_pars_fragment:`#ifdef DITHERING
	vec3 dithering( vec3 color ) {
		float grid_position = rand( gl_FragCoord.xy );
		vec3 dither_shift_RGB = vec3( 0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0 );
		dither_shift_RGB = mix( 2.0 * dither_shift_RGB, -2.0 * dither_shift_RGB, grid_position );
		return color + dither_shift_RGB;
	}
#endif`,roughnessmap_fragment:`float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
	vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
	roughnessFactor *= texelRoughness.g;
#endif`,roughnessmap_pars_fragment:`#ifdef USE_ROUGHNESSMAP
	uniform sampler2D roughnessMap;
#endif`,shadowmap_pars_fragment:`#if NUM_SPOT_LIGHT_COORDS > 0
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#if NUM_SPOT_LIGHT_MAPS > 0
	uniform sampler2D spotLightMap[ NUM_SPOT_LIGHT_MAPS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform sampler2D pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
	float texture2DCompare( sampler2D depths, vec2 uv, float compare ) {
		return step( compare, unpackRGBAToDepth( texture2D( depths, uv ) ) );
	}
	vec2 texture2DDistribution( sampler2D shadow, vec2 uv ) {
		return unpackRGBATo2Half( texture2D( shadow, uv ) );
	}
	float VSMShadow (sampler2D shadow, vec2 uv, float compare ){
		float occlusion = 1.0;
		vec2 distribution = texture2DDistribution( shadow, uv );
		float hard_shadow = step( compare , distribution.x );
		if (hard_shadow != 1.0 ) {
			float distance = compare - distribution.x ;
			float variance = max( 0.00000, distribution.y * distribution.y );
			float softness_probability = variance / (variance + distance * distance );			softness_probability = clamp( ( softness_probability - 0.3 ) / ( 0.95 - 0.3 ), 0.0, 1.0 );			occlusion = clamp( max( hard_shadow, softness_probability ), 0.0, 1.0 );
		}
		return occlusion;
	}
	float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		float shadow = 1.0;
		shadowCoord.xyz /= shadowCoord.w;
		shadowCoord.z += shadowBias;
		bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
		bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
		if ( frustumTest ) {
		#if defined( SHADOWMAP_TYPE_PCF )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float dx0 = - texelSize.x * shadowRadius;
			float dy0 = - texelSize.y * shadowRadius;
			float dx1 = + texelSize.x * shadowRadius;
			float dy1 = + texelSize.y * shadowRadius;
			float dx2 = dx0 / 2.0;
			float dy2 = dy0 / 2.0;
			float dx3 = dx1 / 2.0;
			float dy3 = dy1 / 2.0;
			shadow = (
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy1 ), shadowCoord.z )
			) * ( 1.0 / 17.0 );
		#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float dx = texelSize.x;
			float dy = texelSize.y;
			vec2 uv = shadowCoord.xy;
			vec2 f = fract( uv * shadowMapSize + 0.5 );
			uv -= f * texelSize;
			shadow = (
				texture2DCompare( shadowMap, uv, shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + vec2( dx, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + vec2( 0.0, dy ), shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z ) +
				mix( texture2DCompare( shadowMap, uv + vec2( -dx, 0.0 ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 0.0 ), shadowCoord.z ),
					 f.x ) +
				mix( texture2DCompare( shadowMap, uv + vec2( -dx, dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, dy ), shadowCoord.z ),
					 f.x ) +
				mix( texture2DCompare( shadowMap, uv + vec2( 0.0, -dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 0.0, 2.0 * dy ), shadowCoord.z ),
					 f.y ) +
				mix( texture2DCompare( shadowMap, uv + vec2( dx, -dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( dx, 2.0 * dy ), shadowCoord.z ),
					 f.y ) +
				mix( mix( texture2DCompare( shadowMap, uv + vec2( -dx, -dy ), shadowCoord.z ),
						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, -dy ), shadowCoord.z ),
						  f.x ),
					 mix( texture2DCompare( shadowMap, uv + vec2( -dx, 2.0 * dy ), shadowCoord.z ),
						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 2.0 * dy ), shadowCoord.z ),
						  f.x ),
					 f.y )
			) * ( 1.0 / 9.0 );
		#elif defined( SHADOWMAP_TYPE_VSM )
			shadow = VSMShadow( shadowMap, shadowCoord.xy, shadowCoord.z );
		#else
			shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );
		#endif
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	vec2 cubeToUV( vec3 v, float texelSizeY ) {
		vec3 absV = abs( v );
		float scaleToCube = 1.0 / max( absV.x, max( absV.y, absV.z ) );
		absV *= scaleToCube;
		v *= scaleToCube * ( 1.0 - 2.0 * texelSizeY );
		vec2 planar = v.xy;
		float almostATexel = 1.5 * texelSizeY;
		float almostOne = 1.0 - almostATexel;
		if ( absV.z >= almostOne ) {
			if ( v.z > 0.0 )
				planar.x = 4.0 - v.x;
		} else if ( absV.x >= almostOne ) {
			float signX = sign( v.x );
			planar.x = v.z * signX + 2.0 * signX;
		} else if ( absV.y >= almostOne ) {
			float signY = sign( v.y );
			planar.x = v.x + 2.0 * signY + 2.0;
			planar.y = v.z * signY - 2.0;
		}
		return vec2( 0.125, 0.25 ) * planar + vec2( 0.375, 0.75 );
	}
	float getPointShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		
		float lightToPositionLength = length( lightToPosition );
		if ( lightToPositionLength - shadowCameraFar <= 0.0 && lightToPositionLength - shadowCameraNear >= 0.0 ) {
			float dp = ( lightToPositionLength - shadowCameraNear ) / ( shadowCameraFar - shadowCameraNear );			dp += shadowBias;
			vec3 bd3D = normalize( lightToPosition );
			vec2 texelSize = vec2( 1.0 ) / ( shadowMapSize * vec2( 4.0, 2.0 ) );
			#if defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_PCF_SOFT ) || defined( SHADOWMAP_TYPE_VSM )
				vec2 offset = vec2( - 1, 1 ) * shadowRadius * texelSize.y;
				shadow = (
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxx, texelSize.y ), dp )
				) * ( 1.0 / 9.0 );
			#else
				shadow = texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp );
			#endif
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
#endif`,shadowmap_pars_vertex:`#if NUM_SPOT_LIGHT_COORDS > 0
	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform mat4 pointShadowMatrix[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
#endif`,shadowmap_vertex:`#if ( defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0 ) ) || ( NUM_SPOT_LIGHT_COORDS > 0 )
	vec3 shadowWorldNormal = inverseTransformDirection( transformedNormal, viewMatrix );
	vec4 shadowWorldPosition;
#endif
#if defined( USE_SHADOWMAP )
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );
			vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * pointLightShadows[ i ].shadowNormalBias, 0 );
			vPointShadowCoord[ i ] = pointShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
#endif
#if NUM_SPOT_LIGHT_COORDS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_COORDS; i ++ ) {
		shadowWorldPosition = worldPosition;
		#if ( defined( USE_SHADOWMAP ) && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
			shadowWorldPosition.xyz += shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias;
		#endif
		vSpotLightCoord[ i ] = spotLightMatrix[ i ] * shadowWorldPosition;
	}
	#pragma unroll_loop_end
#endif`,shadowmask_pars_fragment:`float getShadowMask() {
	float shadow = 1.0;
	#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
		directionalLight = directionalLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowIntensity, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
		spotLight = spotLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLight.shadowMapSize, spotLight.shadowIntensity, spotLight.shadowBias, spotLight.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
		pointLight = pointLightShadows[ i ];
		shadow *= receiveShadow ? getPointShadow( pointShadowMap[ i ], pointLight.shadowMapSize, pointLight.shadowIntensity, pointLight.shadowBias, pointLight.shadowRadius, vPointShadowCoord[ i ], pointLight.shadowCameraNear, pointLight.shadowCameraFar ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#endif
	return shadow;
}`,skinbase_vertex:`#ifdef USE_SKINNING
	mat4 boneMatX = getBoneMatrix( skinIndex.x );
	mat4 boneMatY = getBoneMatrix( skinIndex.y );
	mat4 boneMatZ = getBoneMatrix( skinIndex.z );
	mat4 boneMatW = getBoneMatrix( skinIndex.w );
#endif`,skinning_pars_vertex:`#ifdef USE_SKINNING
	uniform mat4 bindMatrix;
	uniform mat4 bindMatrixInverse;
	uniform highp sampler2D boneTexture;
	mat4 getBoneMatrix( const in float i ) {
		int size = textureSize( boneTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( boneTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( boneTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( boneTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( boneTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
#endif`,skinning_vertex:`#ifdef USE_SKINNING
	vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );
	vec4 skinned = vec4( 0.0 );
	skinned += boneMatX * skinVertex * skinWeight.x;
	skinned += boneMatY * skinVertex * skinWeight.y;
	skinned += boneMatZ * skinVertex * skinWeight.z;
	skinned += boneMatW * skinVertex * skinWeight.w;
	transformed = ( bindMatrixInverse * skinned ).xyz;
#endif`,skinnormal_vertex:`#ifdef USE_SKINNING
	mat4 skinMatrix = mat4( 0.0 );
	skinMatrix += skinWeight.x * boneMatX;
	skinMatrix += skinWeight.y * boneMatY;
	skinMatrix += skinWeight.z * boneMatZ;
	skinMatrix += skinWeight.w * boneMatW;
	skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
	objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;
	#ifdef USE_TANGENT
		objectTangent = vec4( skinMatrix * vec4( objectTangent, 0.0 ) ).xyz;
	#endif
#endif`,specularmap_fragment:`float specularStrength;
#ifdef USE_SPECULARMAP
	vec4 texelSpecular = texture2D( specularMap, vSpecularMapUv );
	specularStrength = texelSpecular.r;
#else
	specularStrength = 1.0;
#endif`,specularmap_pars_fragment:`#ifdef USE_SPECULARMAP
	uniform sampler2D specularMap;
#endif`,tonemapping_fragment:`#if defined( TONE_MAPPING )
	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif`,tonemapping_pars_fragment:`#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
uniform float toneMappingExposure;
vec3 LinearToneMapping( vec3 color ) {
	return saturate( toneMappingExposure * color );
}
vec3 ReinhardToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	return saturate( color / ( vec3( 1.0 ) + color ) );
}
vec3 CineonToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	color = max( vec3( 0.0 ), color - 0.004 );
	return pow( ( color * ( 6.2 * color + 0.5 ) ) / ( color * ( 6.2 * color + 1.7 ) + 0.06 ), vec3( 2.2 ) );
}
vec3 RRTAndODTFit( vec3 v ) {
	vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
	vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
	return a / b;
}
vec3 ACESFilmicToneMapping( vec3 color ) {
	const mat3 ACESInputMat = mat3(
		vec3( 0.59719, 0.07600, 0.02840 ),		vec3( 0.35458, 0.90834, 0.13383 ),
		vec3( 0.04823, 0.01566, 0.83777 )
	);
	const mat3 ACESOutputMat = mat3(
		vec3(  1.60475, -0.10208, -0.00327 ),		vec3( -0.53108,  1.10813, -0.07276 ),
		vec3( -0.07367, -0.00605,  1.07602 )
	);
	color *= toneMappingExposure / 0.6;
	color = ACESInputMat * color;
	color = RRTAndODTFit( color );
	color = ACESOutputMat * color;
	return saturate( color );
}
const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
	vec3( 1.6605, - 0.1246, - 0.0182 ),
	vec3( - 0.5876, 1.1329, - 0.1006 ),
	vec3( - 0.0728, - 0.0083, 1.1187 )
);
const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
	vec3( 0.6274, 0.0691, 0.0164 ),
	vec3( 0.3293, 0.9195, 0.0880 ),
	vec3( 0.0433, 0.0113, 0.8956 )
);
vec3 agxDefaultContrastApprox( vec3 x ) {
	vec3 x2 = x * x;
	vec3 x4 = x2 * x2;
	return + 15.5 * x4 * x2
		- 40.14 * x4 * x
		+ 31.96 * x4
		- 6.868 * x2 * x
		+ 0.4298 * x2
		+ 0.1191 * x
		- 0.00232;
}
vec3 AgXToneMapping( vec3 color ) {
	const mat3 AgXInsetMatrix = mat3(
		vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
		vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
		vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 )
	);
	const mat3 AgXOutsetMatrix = mat3(
		vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),
		vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),
		vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 )
	);
	const float AgxMinEv = - 12.47393;	const float AgxMaxEv = 4.026069;
	color *= toneMappingExposure;
	color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
	color = AgXInsetMatrix * color;
	color = max( color, 1e-10 );	color = log2( color );
	color = ( color - AgxMinEv ) / ( AgxMaxEv - AgxMinEv );
	color = clamp( color, 0.0, 1.0 );
	color = agxDefaultContrastApprox( color );
	color = AgXOutsetMatrix * color;
	color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );
	color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
	color = clamp( color, 0.0, 1.0 );
	return color;
}
vec3 NeutralToneMapping( vec3 color ) {
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	color *= toneMappingExposure;
	float x = min( color.r, min( color.g, color.b ) );
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < StartCompression ) return color;
	float d = 1. - StartCompression;
	float newPeak = 1. - d * d / ( peak + d - StartCompression );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}
vec3 CustomToneMapping( vec3 color ) { return color; }`,transmission_fragment:`#ifdef USE_TRANSMISSION
	material.transmission = transmission;
	material.transmissionAlpha = 1.0;
	material.thickness = thickness;
	material.attenuationDistance = attenuationDistance;
	material.attenuationColor = attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
	#endif
	#ifdef USE_THICKNESSMAP
		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	#endif
	vec3 pos = vWorldPosition;
	vec3 v = normalize( cameraPosition - pos );
	vec3 n = inverseTransformDirection( normal, viewMatrix );
	vec4 transmitted = getIBLVolumeRefraction(
		n, v, material.roughness, material.diffuseColor, material.specularColor, material.specularF90,
		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
		material.attenuationColor, material.attenuationDistance );
	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );
	totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );
#endif`,transmission_pars_fragment:`#ifdef USE_TRANSMISSION
	uniform float transmission;
	uniform float thickness;
	uniform float attenuationDistance;
	uniform vec3 attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		uniform sampler2D transmissionMap;
	#endif
	#ifdef USE_THICKNESSMAP
		uniform sampler2D thicknessMap;
	#endif
	uniform vec2 transmissionSamplerSize;
	uniform sampler2D transmissionSamplerMap;
	uniform mat4 modelMatrix;
	uniform mat4 projectionMatrix;
	varying vec3 vWorldPosition;
	float w0( float a ) {
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - a + 3.0 ) - 3.0 ) + 1.0 );
	}
	float w1( float a ) {
		return ( 1.0 / 6.0 ) * ( a *  a * ( 3.0 * a - 6.0 ) + 4.0 );
	}
	float w2( float a ){
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - 3.0 * a + 3.0 ) + 3.0 ) + 1.0 );
	}
	float w3( float a ) {
		return ( 1.0 / 6.0 ) * ( a * a * a );
	}
	float g0( float a ) {
		return w0( a ) + w1( a );
	}
	float g1( float a ) {
		return w2( a ) + w3( a );
	}
	float h0( float a ) {
		return - 1.0 + w1( a ) / ( w0( a ) + w1( a ) );
	}
	float h1( float a ) {
		return 1.0 + w3( a ) / ( w2( a ) + w3( a ) );
	}
	vec4 bicubic( sampler2D tex, vec2 uv, vec4 texelSize, float lod ) {
		uv = uv * texelSize.zw + 0.5;
		vec2 iuv = floor( uv );
		vec2 fuv = fract( uv );
		float g0x = g0( fuv.x );
		float g1x = g1( fuv.x );
		float h0x = h0( fuv.x );
		float h1x = h1( fuv.x );
		float h0y = h0( fuv.y );
		float h1y = h1( fuv.y );
		vec2 p0 = ( vec2( iuv.x + h0x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p1 = ( vec2( iuv.x + h1x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p2 = ( vec2( iuv.x + h0x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		vec2 p3 = ( vec2( iuv.x + h1x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		return g0( fuv.y ) * ( g0x * textureLod( tex, p0, lod ) + g1x * textureLod( tex, p1, lod ) ) +
			g1( fuv.y ) * ( g0x * textureLod( tex, p2, lod ) + g1x * textureLod( tex, p3, lod ) );
	}
	vec4 textureBicubic( sampler2D sampler, vec2 uv, float lod ) {
		vec2 fLodSize = vec2( textureSize( sampler, int( lod ) ) );
		vec2 cLodSize = vec2( textureSize( sampler, int( lod + 1.0 ) ) );
		vec2 fLodSizeInv = 1.0 / fLodSize;
		vec2 cLodSizeInv = 1.0 / cLodSize;
		vec4 fSample = bicubic( sampler, uv, vec4( fLodSizeInv, fLodSize ), floor( lod ) );
		vec4 cSample = bicubic( sampler, uv, vec4( cLodSizeInv, cLodSize ), ceil( lod ) );
		return mix( fSample, cSample, fract( lod ) );
	}
	vec3 getVolumeTransmissionRay( const in vec3 n, const in vec3 v, const in float thickness, const in float ior, const in mat4 modelMatrix ) {
		vec3 refractionVector = refract( - v, normalize( n ), 1.0 / ior );
		vec3 modelScale;
		modelScale.x = length( vec3( modelMatrix[ 0 ].xyz ) );
		modelScale.y = length( vec3( modelMatrix[ 1 ].xyz ) );
		modelScale.z = length( vec3( modelMatrix[ 2 ].xyz ) );
		return normalize( refractionVector ) * thickness * modelScale;
	}
	float applyIorToRoughness( const in float roughness, const in float ior ) {
		return roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 );
	}
	vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {
		float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );
		return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );
	}
	vec3 volumeAttenuation( const in float transmissionDistance, const in vec3 attenuationColor, const in float attenuationDistance ) {
		if ( isinf( attenuationDistance ) ) {
			return vec3( 1.0 );
		} else {
			vec3 attenuationCoefficient = -log( attenuationColor ) / attenuationDistance;
			vec3 transmittance = exp( - attenuationCoefficient * transmissionDistance );			return transmittance;
		}
	}
	vec4 getIBLVolumeRefraction( const in vec3 n, const in vec3 v, const in float roughness, const in vec3 diffuseColor,
		const in vec3 specularColor, const in float specularF90, const in vec3 position, const in mat4 modelMatrix,
		const in mat4 viewMatrix, const in mat4 projMatrix, const in float dispersion, const in float ior, const in float thickness,
		const in vec3 attenuationColor, const in float attenuationDistance ) {
		vec4 transmittedLight;
		vec3 transmittance;
		#ifdef USE_DISPERSION
			float halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;
			vec3 iors = vec3( ior - halfSpread, ior, ior + halfSpread );
			for ( int i = 0; i < 3; i ++ ) {
				vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, iors[ i ], modelMatrix );
				vec3 refractedRayExit = position + transmissionRay;
		
				vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
				vec2 refractionCoords = ndcPos.xy / ndcPos.w;
				refractionCoords += 1.0;
				refractionCoords /= 2.0;
		
				vec4 transmissionSample = getTransmissionSample( refractionCoords, roughness, iors[ i ] );
				transmittedLight[ i ] = transmissionSample[ i ];
				transmittedLight.a += transmissionSample.a;
				transmittance[ i ] = diffuseColor[ i ] * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance )[ i ];
			}
			transmittedLight.a /= 3.0;
		
		#else
		
			vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, ior, modelMatrix );
			vec3 refractedRayExit = position + transmissionRay;
			vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
			vec2 refractionCoords = ndcPos.xy / ndcPos.w;
			refractionCoords += 1.0;
			refractionCoords /= 2.0;
			transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );
			transmittance = diffuseColor * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance );
		
		#endif
		vec3 attenuatedColor = transmittance * transmittedLight.rgb;
		vec3 F = EnvironmentBRDF( n, v, specularColor, specularF90, roughness );
		float transmittanceFactor = ( transmittance.r + transmittance.g + transmittance.b ) / 3.0;
		return vec4( ( 1.0 - F ) * attenuatedColor, 1.0 - ( 1.0 - transmittedLight.a ) * transmittanceFactor );
	}
#endif`,uv_pars_fragment:`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_SPECULARMAP
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,uv_pars_vertex:`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	uniform mat3 mapTransform;
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	uniform mat3 alphaMapTransform;
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	uniform mat3 lightMapTransform;
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	uniform mat3 aoMapTransform;
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	uniform mat3 bumpMapTransform;
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	uniform mat3 normalMapTransform;
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_DISPLACEMENTMAP
	uniform mat3 displacementMapTransform;
	varying vec2 vDisplacementMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	uniform mat3 emissiveMapTransform;
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	uniform mat3 metalnessMapTransform;
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	uniform mat3 roughnessMapTransform;
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	uniform mat3 anisotropyMapTransform;
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	uniform mat3 clearcoatMapTransform;
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform mat3 clearcoatNormalMapTransform;
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform mat3 clearcoatRoughnessMapTransform;
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	uniform mat3 sheenColorMapTransform;
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	uniform mat3 sheenRoughnessMapTransform;
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	uniform mat3 iridescenceMapTransform;
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform mat3 iridescenceThicknessMapTransform;
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SPECULARMAP
	uniform mat3 specularMapTransform;
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	uniform mat3 specularColorMapTransform;
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	uniform mat3 specularIntensityMapTransform;
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,uv_vertex:`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	vUv = vec3( uv, 1 ).xy;
#endif
#ifdef USE_MAP
	vMapUv = ( mapTransform * vec3( MAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ALPHAMAP
	vAlphaMapUv = ( alphaMapTransform * vec3( ALPHAMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_LIGHTMAP
	vLightMapUv = ( lightMapTransform * vec3( LIGHTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_AOMAP
	vAoMapUv = ( aoMapTransform * vec3( AOMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_BUMPMAP
	vBumpMapUv = ( bumpMapTransform * vec3( BUMPMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_NORMALMAP
	vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_DISPLACEMENTMAP
	vDisplacementMapUv = ( displacementMapTransform * vec3( DISPLACEMENTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_EMISSIVEMAP
	vEmissiveMapUv = ( emissiveMapTransform * vec3( EMISSIVEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_METALNESSMAP
	vMetalnessMapUv = ( metalnessMapTransform * vec3( METALNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ROUGHNESSMAP
	vRoughnessMapUv = ( roughnessMapTransform * vec3( ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ANISOTROPYMAP
	vAnisotropyMapUv = ( anisotropyMapTransform * vec3( ANISOTROPYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOATMAP
	vClearcoatMapUv = ( clearcoatMapTransform * vec3( CLEARCOATMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	vClearcoatNormalMapUv = ( clearcoatNormalMapTransform * vec3( CLEARCOAT_NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	vClearcoatRoughnessMapUv = ( clearcoatRoughnessMapTransform * vec3( CLEARCOAT_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCEMAP
	vIridescenceMapUv = ( iridescenceMapTransform * vec3( IRIDESCENCEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	vIridescenceThicknessMapUv = ( iridescenceThicknessMapTransform * vec3( IRIDESCENCE_THICKNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_COLORMAP
	vSheenColorMapUv = ( sheenColorMapTransform * vec3( SHEEN_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	vSheenRoughnessMapUv = ( sheenRoughnessMapTransform * vec3( SHEEN_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULARMAP
	vSpecularMapUv = ( specularMapTransform * vec3( SPECULARMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_COLORMAP
	vSpecularColorMapUv = ( specularColorMapTransform * vec3( SPECULAR_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	vSpecularIntensityMapUv = ( specularIntensityMapTransform * vec3( SPECULAR_INTENSITYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_TRANSMISSIONMAP
	vTransmissionMapUv = ( transmissionMapTransform * vec3( TRANSMISSIONMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_THICKNESSMAP
	vThicknessMapUv = ( thicknessMapTransform * vec3( THICKNESSMAP_UV, 1 ) ).xy;
#endif`,worldpos_vertex:`#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
	vec4 worldPosition = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
		worldPosition = batchingMatrix * worldPosition;
	#endif
	#ifdef USE_INSTANCING
		worldPosition = instanceMatrix * worldPosition;
	#endif
	worldPosition = modelMatrix * worldPosition;
#endif`,background_vert:`varying vec2 vUv;
uniform mat3 uvTransform;
void main() {
	vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	gl_Position = vec4( position.xy, 1.0, 1.0 );
}`,background_frag:`uniform sampler2D t2D;
uniform float backgroundIntensity;
varying vec2 vUv;
void main() {
	vec4 texColor = texture2D( t2D, vUv );
	#ifdef DECODE_VIDEO_TEXTURE
		texColor = vec4( mix( pow( texColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), texColor.rgb * 0.0773993808, vec3( lessThanEqual( texColor.rgb, vec3( 0.04045 ) ) ) ), texColor.w );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,backgroundCube_vert:`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,backgroundCube_frag:`#ifdef ENVMAP_TYPE_CUBE
	uniform samplerCube envMap;
#elif defined( ENVMAP_TYPE_CUBE_UV )
	uniform sampler2D envMap;
#endif
uniform float flipEnvMap;
uniform float backgroundBlurriness;
uniform float backgroundIntensity;
uniform mat3 backgroundRotation;
varying vec3 vWorldDirection;
#include <cube_uv_reflection_fragment>
void main() {
	#ifdef ENVMAP_TYPE_CUBE
		vec4 texColor = textureCube( envMap, backgroundRotation * vec3( flipEnvMap * vWorldDirection.x, vWorldDirection.yz ) );
	#elif defined( ENVMAP_TYPE_CUBE_UV )
		vec4 texColor = textureCubeUV( envMap, backgroundRotation * vWorldDirection, backgroundBlurriness );
	#else
		vec4 texColor = vec4( 0.0, 0.0, 0.0, 1.0 );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,cube_vert:`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,cube_frag:`uniform samplerCube tCube;
uniform float tFlip;
uniform float opacity;
varying vec3 vWorldDirection;
void main() {
	vec4 texColor = textureCube( tCube, vec3( tFlip * vWorldDirection.x, vWorldDirection.yz ) );
	gl_FragColor = texColor;
	gl_FragColor.a *= opacity;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,depth_vert:`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec2 vHighPrecisionZW;
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vHighPrecisionZW = gl_Position.zw;
}`,depth_frag:`#if DEPTH_PACKING == 3200
	uniform float opacity;
#endif
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
varying vec2 vHighPrecisionZW;
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#if DEPTH_PACKING == 3200
		diffuseColor.a = opacity;
	#endif
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <logdepthbuf_fragment>
	float fragCoordZ = 0.5 * vHighPrecisionZW[0] / vHighPrecisionZW[1] + 0.5;
	#if DEPTH_PACKING == 3200
		gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );
	#elif DEPTH_PACKING == 3201
		gl_FragColor = packDepthToRGBA( fragCoordZ );
	#elif DEPTH_PACKING == 3202
		gl_FragColor = vec4( packDepthToRGB( fragCoordZ ), 1.0 );
	#elif DEPTH_PACKING == 3203
		gl_FragColor = vec4( packDepthToRG( fragCoordZ ), 0.0, 1.0 );
	#endif
}`,distanceRGBA_vert:`#define DISTANCE
varying vec3 vWorldPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <worldpos_vertex>
	#include <clipping_planes_vertex>
	vWorldPosition = worldPosition.xyz;
}`,distanceRGBA_frag:`#define DISTANCE
uniform vec3 referencePosition;
uniform float nearDistance;
uniform float farDistance;
varying vec3 vWorldPosition;
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <clipping_planes_pars_fragment>
void main () {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	float dist = length( vWorldPosition - referencePosition );
	dist = ( dist - nearDistance ) / ( farDistance - nearDistance );
	dist = saturate( dist );
	gl_FragColor = packDepthToRGBA( dist );
}`,equirect_vert:`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
}`,equirect_frag:`uniform sampler2D tEquirect;
varying vec3 vWorldDirection;
#include <common>
void main() {
	vec3 direction = normalize( vWorldDirection );
	vec2 sampleUV = equirectUv( direction );
	gl_FragColor = texture2D( tEquirect, sampleUV );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,linedashed_vert:`uniform float scale;
attribute float lineDistance;
varying float vLineDistance;
#include <common>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	vLineDistance = scale * lineDistance;
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,linedashed_frag:`uniform vec3 diffuse;
uniform float opacity;
uniform float dashSize;
uniform float totalSize;
varying float vLineDistance;
#include <common>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	if ( mod( vLineDistance, totalSize ) > dashSize ) {
		discard;
	}
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,meshbasic_vert:`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinbase_vertex>
		#include <skinnormal_vertex>
		#include <defaultnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <fog_vertex>
}`,meshbasic_frag:`uniform vec3 diffuse;
uniform float opacity;
#ifndef FLAT_SHADED
	varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;
	#else
		reflectedLight.indirectDiffuse += vec3( 1.0 );
	#endif
	#include <aomap_fragment>
	reflectedLight.indirectDiffuse *= diffuseColor.rgb;
	vec3 outgoingLight = reflectedLight.indirectDiffuse;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,meshlambert_vert:`#define LAMBERT
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,meshlambert_frag:`#define LAMBERT
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_lambert_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_lambert_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,meshmatcap_vert:`#define MATCAP
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <displacementmap_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
	vViewPosition = - mvPosition.xyz;
}`,meshmatcap_frag:`#define MATCAP
uniform vec3 diffuse;
uniform float opacity;
uniform sampler2D matcap;
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	vec3 viewDir = normalize( vViewPosition );
	vec3 x = normalize( vec3( viewDir.z, 0.0, - viewDir.x ) );
	vec3 y = cross( viewDir, x );
	vec2 uv = vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;
	#ifdef USE_MATCAP
		vec4 matcapColor = texture2D( matcap, uv );
	#else
		vec4 matcapColor = vec4( vec3( mix( 0.2, 0.8, uv.y ) ), 1.0 );
	#endif
	vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,meshnormal_vert:`#define NORMAL
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	vViewPosition = - mvPosition.xyz;
#endif
}`,meshnormal_frag:`#define NORMAL
uniform float opacity;
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <packing>
#include <uv_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	gl_FragColor = vec4( packNormalToRGB( normal ), diffuseColor.a );
	#ifdef OPAQUE
		gl_FragColor.a = 1.0;
	#endif
}`,meshphong_vert:`#define PHONG
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,meshphong_frag:`#define PHONG
uniform vec3 diffuse;
uniform vec3 emissive;
uniform vec3 specular;
uniform float shininess;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_phong_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_phong_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,meshphysical_vert:`#define STANDARD
varying vec3 vViewPosition;
#ifdef USE_TRANSMISSION
	varying vec3 vWorldPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
#ifdef USE_TRANSMISSION
	vWorldPosition = worldPosition.xyz;
#endif
}`,meshphysical_frag:`#define STANDARD
#ifdef PHYSICAL
	#define IOR
	#define USE_SPECULAR
#endif
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;
#ifdef IOR
	uniform float ior;
#endif
#ifdef USE_SPECULAR
	uniform float specularIntensity;
	uniform vec3 specularColor;
	#ifdef USE_SPECULAR_COLORMAP
		uniform sampler2D specularColorMap;
	#endif
	#ifdef USE_SPECULAR_INTENSITYMAP
		uniform sampler2D specularIntensityMap;
	#endif
#endif
#ifdef USE_CLEARCOAT
	uniform float clearcoat;
	uniform float clearcoatRoughness;
#endif
#ifdef USE_DISPERSION
	uniform float dispersion;
#endif
#ifdef USE_IRIDESCENCE
	uniform float iridescence;
	uniform float iridescenceIOR;
	uniform float iridescenceThicknessMinimum;
	uniform float iridescenceThicknessMaximum;
#endif
#ifdef USE_SHEEN
	uniform vec3 sheenColor;
	uniform float sheenRoughness;
	#ifdef USE_SHEEN_COLORMAP
		uniform sampler2D sheenColorMap;
	#endif
	#ifdef USE_SHEEN_ROUGHNESSMAP
		uniform sampler2D sheenRoughnessMap;
	#endif
#endif
#ifdef USE_ANISOTROPY
	uniform vec2 anisotropyVector;
	#ifdef USE_ANISOTROPYMAP
		uniform sampler2D anisotropyMap;
	#endif
#endif
varying vec3 vViewPosition;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <iridescence_fragment>
#include <cube_uv_reflection_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_physical_pars_fragment>
#include <transmission_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <clearcoat_pars_fragment>
#include <iridescence_pars_fragment>
#include <roughnessmap_pars_fragment>
#include <metalnessmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <clearcoat_normal_fragment_begin>
	#include <clearcoat_normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_physical_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
	vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
	#include <transmission_fragment>
	vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
	#ifdef USE_SHEEN
		float sheenEnergyComp = 1.0 - 0.157 * max3( material.sheenColor );
		outgoingLight = outgoingLight * sheenEnergyComp + sheenSpecularDirect + sheenSpecularIndirect;
	#endif
	#ifdef USE_CLEARCOAT
		float dotNVcc = saturate( dot( geometryClearcoatNormal, geometryViewDir ) );
		vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );
		outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
	#endif
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,meshtoon_vert:`#define TOON
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,meshtoon_frag:`#define TOON
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <gradientmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_toon_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_toon_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,points_vert:`uniform float size;
uniform float scale;
#include <common>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
#ifdef USE_POINTS_UV
	varying vec2 vUv;
	uniform mat3 uvTransform;
#endif
void main() {
	#ifdef USE_POINTS_UV
		vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	#endif
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	gl_PointSize = size;
	#ifdef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) gl_PointSize *= ( scale / - mvPosition.z );
	#endif
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <fog_vertex>
}`,points_frag:`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <color_pars_fragment>
#include <map_particle_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_particle_fragment>
	#include <color_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,shadow_vert:`#include <common>
#include <batching_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,shadow_frag:`uniform vec3 color;
uniform float opacity;
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <logdepthbuf_pars_fragment>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
void main() {
	#include <logdepthbuf_fragment>
	gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,sprite_vert:`uniform float rotation;
uniform vec2 center;
#include <common>
#include <uv_pars_vertex>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	vec4 mvPosition = modelViewMatrix[ 3 ];
	vec2 scale = vec2( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ) );
	#ifndef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) scale *= - mvPosition.z;
	#endif
	vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;
	vec2 rotatedPosition;
	rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;
	rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;
	mvPosition.xy += rotatedPosition;
	gl_Position = projectionMatrix * mvPosition;
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,sprite_frag:`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`},le={common:{diffuse:{value:new Me(16777215)},opacity:{value:1},map:{value:null},mapTransform:{value:new Ie},alphaMap:{value:null},alphaMapTransform:{value:new Ie},alphaTest:{value:0}},specularmap:{specularMap:{value:null},specularMapTransform:{value:new Ie}},envmap:{envMap:{value:null},envMapRotation:{value:new Ie},flipEnvMap:{value:-1},reflectivity:{value:1},ior:{value:1.5},refractionRatio:{value:.98}},aomap:{aoMap:{value:null},aoMapIntensity:{value:1},aoMapTransform:{value:new Ie}},lightmap:{lightMap:{value:null},lightMapIntensity:{value:1},lightMapTransform:{value:new Ie}},bumpmap:{bumpMap:{value:null},bumpMapTransform:{value:new Ie},bumpScale:{value:1}},normalmap:{normalMap:{value:null},normalMapTransform:{value:new Ie},normalScale:{value:new ne(1,1)}},displacementmap:{displacementMap:{value:null},displacementMapTransform:{value:new Ie},displacementScale:{value:1},displacementBias:{value:0}},emissivemap:{emissiveMap:{value:null},emissiveMapTransform:{value:new Ie}},metalnessmap:{metalnessMap:{value:null},metalnessMapTransform:{value:new Ie}},roughnessmap:{roughnessMap:{value:null},roughnessMapTransform:{value:new Ie}},gradientmap:{gradientMap:{value:null}},fog:{fogDensity:{value:25e-5},fogNear:{value:1},fogFar:{value:2e3},fogColor:{value:new Me(16777215)}},lights:{ambientLightColor:{value:[]},lightProbe:{value:[]},directionalLights:{value:[],properties:{direction:{},color:{}}},directionalLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},directionalShadowMap:{value:[]},directionalShadowMatrix:{value:[]},spotLights:{value:[],properties:{color:{},position:{},direction:{},distance:{},coneCos:{},penumbraCos:{},decay:{}}},spotLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},spotLightMap:{value:[]},spotShadowMap:{value:[]},spotLightMatrix:{value:[]},pointLights:{value:[],properties:{color:{},position:{},decay:{},distance:{}}},pointLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{},shadowCameraNear:{},shadowCameraFar:{}}},pointShadowMap:{value:[]},pointShadowMatrix:{value:[]},hemisphereLights:{value:[],properties:{direction:{},skyColor:{},groundColor:{}}},rectAreaLights:{value:[],properties:{color:{},position:{},width:{},height:{}}},ltc_1:{value:null},ltc_2:{value:null}},points:{diffuse:{value:new Me(16777215)},opacity:{value:1},size:{value:1},scale:{value:1},map:{value:null},alphaMap:{value:null},alphaMapTransform:{value:new Ie},alphaTest:{value:0},uvTransform:{value:new Ie}},sprite:{diffuse:{value:new Me(16777215)},opacity:{value:1},center:{value:new ne(.5,.5)},rotation:{value:0},map:{value:null},mapTransform:{value:new Ie},alphaMap:{value:null},alphaMapTransform:{value:new Ie},alphaTest:{value:0}}},wn={basic:{uniforms:kt([le.common,le.specularmap,le.envmap,le.aomap,le.lightmap,le.fog]),vertexShader:De.meshbasic_vert,fragmentShader:De.meshbasic_frag},lambert:{uniforms:kt([le.common,le.specularmap,le.envmap,le.aomap,le.lightmap,le.emissivemap,le.bumpmap,le.normalmap,le.displacementmap,le.fog,le.lights,{emissive:{value:new Me(0)}}]),vertexShader:De.meshlambert_vert,fragmentShader:De.meshlambert_frag},phong:{uniforms:kt([le.common,le.specularmap,le.envmap,le.aomap,le.lightmap,le.emissivemap,le.bumpmap,le.normalmap,le.displacementmap,le.fog,le.lights,{emissive:{value:new Me(0)},specular:{value:new Me(1118481)},shininess:{value:30}}]),vertexShader:De.meshphong_vert,fragmentShader:De.meshphong_frag},standard:{uniforms:kt([le.common,le.envmap,le.aomap,le.lightmap,le.emissivemap,le.bumpmap,le.normalmap,le.displacementmap,le.roughnessmap,le.metalnessmap,le.fog,le.lights,{emissive:{value:new Me(0)},roughness:{value:1},metalness:{value:0},envMapIntensity:{value:1}}]),vertexShader:De.meshphysical_vert,fragmentShader:De.meshphysical_frag},toon:{uniforms:kt([le.common,le.aomap,le.lightmap,le.emissivemap,le.bumpmap,le.normalmap,le.displacementmap,le.gradientmap,le.fog,le.lights,{emissive:{value:new Me(0)}}]),vertexShader:De.meshtoon_vert,fragmentShader:De.meshtoon_frag},matcap:{uniforms:kt([le.common,le.bumpmap,le.normalmap,le.displacementmap,le.fog,{matcap:{value:null}}]),vertexShader:De.meshmatcap_vert,fragmentShader:De.meshmatcap_frag},points:{uniforms:kt([le.points,le.fog]),vertexShader:De.points_vert,fragmentShader:De.points_frag},dashed:{uniforms:kt([le.common,le.fog,{scale:{value:1},dashSize:{value:1},totalSize:{value:2}}]),vertexShader:De.linedashed_vert,fragmentShader:De.linedashed_frag},depth:{uniforms:kt([le.common,le.displacementmap]),vertexShader:De.depth_vert,fragmentShader:De.depth_frag},normal:{uniforms:kt([le.common,le.bumpmap,le.normalmap,le.displacementmap,{opacity:{value:1}}]),vertexShader:De.meshnormal_vert,fragmentShader:De.meshnormal_frag},sprite:{uniforms:kt([le.sprite,le.fog]),vertexShader:De.sprite_vert,fragmentShader:De.sprite_frag},background:{uniforms:{uvTransform:{value:new Ie},t2D:{value:null},backgroundIntensity:{value:1}},vertexShader:De.background_vert,fragmentShader:De.background_frag},backgroundCube:{uniforms:{envMap:{value:null},flipEnvMap:{value:-1},backgroundBlurriness:{value:0},backgroundIntensity:{value:1},backgroundRotation:{value:new Ie}},vertexShader:De.backgroundCube_vert,fragmentShader:De.backgroundCube_frag},cube:{uniforms:{tCube:{value:null},tFlip:{value:-1},opacity:{value:1}},vertexShader:De.cube_vert,fragmentShader:De.cube_frag},equirect:{uniforms:{tEquirect:{value:null}},vertexShader:De.equirect_vert,fragmentShader:De.equirect_frag},distanceRGBA:{uniforms:kt([le.common,le.displacementmap,{referencePosition:{value:new b},nearDistance:{value:1},farDistance:{value:1e3}}]),vertexShader:De.distanceRGBA_vert,fragmentShader:De.distanceRGBA_frag},shadow:{uniforms:kt([le.lights,le.fog,{color:{value:new Me(0)},opacity:{value:1}}]),vertexShader:De.shadow_vert,fragmentShader:De.shadow_frag}};wn.physical={uniforms:kt([wn.standard.uniforms,{clearcoat:{value:0},clearcoatMap:{value:null},clearcoatMapTransform:{value:new Ie},clearcoatNormalMap:{value:null},clearcoatNormalMapTransform:{value:new Ie},clearcoatNormalScale:{value:new ne(1,1)},clearcoatRoughness:{value:0},clearcoatRoughnessMap:{value:null},clearcoatRoughnessMapTransform:{value:new Ie},dispersion:{value:0},iridescence:{value:0},iridescenceMap:{value:null},iridescenceMapTransform:{value:new Ie},iridescenceIOR:{value:1.3},iridescenceThicknessMinimum:{value:100},iridescenceThicknessMaximum:{value:400},iridescenceThicknessMap:{value:null},iridescenceThicknessMapTransform:{value:new Ie},sheen:{value:0},sheenColor:{value:new Me(0)},sheenColorMap:{value:null},sheenColorMapTransform:{value:new Ie},sheenRoughness:{value:1},sheenRoughnessMap:{value:null},sheenRoughnessMapTransform:{value:new Ie},transmission:{value:0},transmissionMap:{value:null},transmissionMapTransform:{value:new Ie},transmissionSamplerSize:{value:new ne},transmissionSamplerMap:{value:null},thickness:{value:0},thicknessMap:{value:null},thicknessMapTransform:{value:new Ie},attenuationDistance:{value:0},attenuationColor:{value:new Me(0)},specularColor:{value:new Me(1,1,1)},specularColorMap:{value:null},specularColorMapTransform:{value:new Ie},specularIntensity:{value:1},specularIntensityMap:{value:null},specularIntensityMapTransform:{value:new Ie},anisotropyVector:{value:new ne},anisotropyMap:{value:null},anisotropyMapTransform:{value:new Ie}}]),vertexShader:De.meshphysical_vert,fragmentShader:De.meshphysical_frag};var aa={r:0,b:0,g:0},Ti=new yn,Qm=new Ce;function eg(n,e,t,i,r,s,a){let o=new Me(0),l,c,h=s===!0?0:1,d=null,u=0,p=null;function m(f){let v=f.isScene===!0?f.background:null;return v&&v.isTexture&&(v=(f.backgroundBlurriness>0?t:e).get(v)),v}function g(f,v){f.getRGB(aa,ip(n)),i.buffers.color.setClear(aa.r,aa.g,aa.b,v,a)}return{getClearColor:function(){return o},setClearColor:function(f,v=1){o.set(f),h=v,g(o,h)},getClearAlpha:function(){return h},setClearAlpha:function(f){h=f,g(o,h)},render:function(f){let v=!1,y=m(f);y===null?g(o,h):y&&y.isColor&&(g(y,1),v=!0);let x=n.xr.getEnvironmentBlendMode();x==="additive"?i.buffers.color.setClear(0,0,0,1,a):x==="alpha-blend"&&i.buffers.color.setClear(0,0,0,0,a),(n.autoClear||v)&&(i.buffers.depth.setTest(!0),i.buffers.depth.setMask(!0),i.buffers.color.setMask(!0),n.clear(n.autoClearColor,n.autoClearDepth,n.autoClearStencil))},addToRenderList:function(f,v){let y=m(v);y&&(y.isCubeTexture||y.mapping===ro)?(c===void 0&&(c=new oe(new ut(1,1,1),new Dt({name:"BackgroundCubeMaterial",uniforms:Mr(wn.backgroundCube.uniforms),vertexShader:wn.backgroundCube.vertexShader,fragmentShader:wn.backgroundCube.fragmentShader,side:1,depthTest:!1,depthWrite:!1,fog:!1})),c.geometry.deleteAttribute("normal"),c.geometry.deleteAttribute("uv"),c.onBeforeRender=function(x,_,M){this.matrixWorld.copyPosition(M.matrixWorld)},Object.defineProperty(c.material,"envMap",{get:function(){return this.uniforms.envMap.value}}),r.update(c)),Ti.copy(v.backgroundRotation),Ti.x*=-1,Ti.y*=-1,Ti.z*=-1,y.isCubeTexture&&y.isRenderTargetTexture===!1&&(Ti.y*=-1,Ti.z*=-1),c.material.uniforms.envMap.value=y,c.material.uniforms.flipEnvMap.value=y.isCubeTexture&&y.isRenderTargetTexture===!1?-1:1,c.material.uniforms.backgroundBlurriness.value=v.backgroundBlurriness,c.material.uniforms.backgroundIntensity.value=v.backgroundIntensity,c.material.uniforms.backgroundRotation.value.setFromMatrix4(Qm.makeRotationFromEuler(Ti)),c.material.toneMapped=Xe.getTransfer(y.colorSpace)!==Ke,d===y&&u===y.version&&p===n.toneMapping||(c.material.needsUpdate=!0,d=y,u=y.version,p=n.toneMapping),c.layers.enableAll(),f.unshift(c,c.geometry,c.material,0,0,null)):y&&y.isTexture&&(l===void 0&&(l=new oe(new dt(2,2),new Dt({name:"BackgroundMaterial",uniforms:Mr(wn.background.uniforms),vertexShader:wn.background.vertexShader,fragmentShader:wn.background.fragmentShader,side:0,depthTest:!1,depthWrite:!1,fog:!1})),l.geometry.deleteAttribute("normal"),Object.defineProperty(l.material,"map",{get:function(){return this.uniforms.t2D.value}}),r.update(l)),l.material.uniforms.t2D.value=y,l.material.uniforms.backgroundIntensity.value=v.backgroundIntensity,l.material.toneMapped=Xe.getTransfer(y.colorSpace)!==Ke,y.matrixAutoUpdate===!0&&y.updateMatrix(),l.material.uniforms.uvTransform.value.copy(y.matrix),d===y&&u===y.version&&p===n.toneMapping||(l.material.needsUpdate=!0,d=y,u=y.version,p=n.toneMapping),l.layers.enableAll(),f.unshift(l,l.geometry,l.material,0,0,null))}}}function tg(n,e){let t=n.getParameter(n.MAX_VERTEX_ATTRIBS),i={},r=c(null),s=r,a=!1;function o(v){return n.bindVertexArray(v)}function l(v){return n.deleteVertexArray(v)}function c(v){let y=[],x=[],_=[];for(let M=0;M<t;M++)y[M]=0,x[M]=0,_[M]=0;return{geometry:null,program:null,wireframe:!1,newAttributes:y,enabledAttributes:x,attributeDivisors:_,object:v,attributes:{},index:null}}function h(){let v=s.newAttributes;for(let y=0,x=v.length;y<x;y++)v[y]=0}function d(v){u(v,0)}function u(v,y){let x=s.newAttributes,_=s.enabledAttributes,M=s.attributeDivisors;x[v]=1,_[v]===0&&(n.enableVertexAttribArray(v),_[v]=1),M[v]!==y&&(n.vertexAttribDivisor(v,y),M[v]=y)}function p(){let v=s.newAttributes,y=s.enabledAttributes;for(let x=0,_=y.length;x<_;x++)y[x]!==v[x]&&(n.disableVertexAttribArray(x),y[x]=0)}function m(v,y,x,_,M,T,C){C===!0?n.vertexAttribIPointer(v,y,x,M,T):n.vertexAttribPointer(v,y,x,_,M,T)}function g(){f(),a=!0,s!==r&&(s=r,o(s.object))}function f(){r.geometry=null,r.program=null,r.wireframe=!1}return{setup:function(v,y,x,_,M){let T=!1,C=(function(I,D,B){let O=B.wireframe===!0,z=i[I.id];z===void 0&&(z={},i[I.id]=z);let X=z[D.id];X===void 0&&(X={},z[D.id]=X);let V=X[O];return V===void 0&&(V=c(n.createVertexArray()),X[O]=V),V})(_,x,y);s!==C&&(s=C,o(s.object)),T=(function(I,D,B,O){let z=s.attributes,X=D.attributes,V=0,Y=B.getAttributes();for(let Z in Y)if(Y[Z].location>=0){let re=z[Z],ie=X[Z];if(ie===void 0&&(Z==="instanceMatrix"&&I.instanceMatrix&&(ie=I.instanceMatrix),Z==="instanceColor"&&I.instanceColor&&(ie=I.instanceColor)),re===void 0||re.attribute!==ie||ie&&re.data!==ie.data)return!0;V++}return s.attributesNum!==V||s.index!==O})(v,_,x,M),T&&(function(I,D,B,O){let z={},X=D.attributes,V=0,Y=B.getAttributes();for(let Z in Y)if(Y[Z].location>=0){let re=X[Z];re===void 0&&(Z==="instanceMatrix"&&I.instanceMatrix&&(re=I.instanceMatrix),Z==="instanceColor"&&I.instanceColor&&(re=I.instanceColor));let ie={};ie.attribute=re,re&&re.data&&(ie.data=re.data),z[Z]=ie,V++}s.attributes=z,s.attributesNum=V,s.index=O})(v,_,x,M),M!==null&&e.update(M,n.ELEMENT_ARRAY_BUFFER),(T||a)&&(a=!1,(function(I,D,B,O){h();let z=O.attributes,X=B.getAttributes(),V=D.defaultAttributeValues;for(let Y in X){let Z=X[Y];if(Z.location>=0){let re=z[Y];if(re===void 0&&(Y==="instanceMatrix"&&I.instanceMatrix&&(re=I.instanceMatrix),Y==="instanceColor"&&I.instanceColor&&(re=I.instanceColor)),re!==void 0){let ie=re.normalized,ge=re.itemSize,_e=e.get(re);if(_e===void 0)continue;let te=_e.buffer,ae=_e.type,pe=_e.bytesPerElement,fe=ae===n.INT||ae===n.UNSIGNED_INT||re.gpuType===Jc;if(re.isInterleavedBufferAttribute){let ce=re.data,A=ce.stride,w=re.offset;if(ce.isInstancedInterleavedBuffer){for(let N=0;N<Z.locationSize;N++)u(Z.location+N,ce.meshPerAttribute);I.isInstancedMesh!==!0&&O._maxInstanceCount===void 0&&(O._maxInstanceCount=ce.meshPerAttribute*ce.count)}else for(let N=0;N<Z.locationSize;N++)d(Z.location+N);n.bindBuffer(n.ARRAY_BUFFER,te);for(let N=0;N<Z.locationSize;N++)m(Z.location+N,ge/Z.locationSize,ae,ie,A*pe,(w+ge/Z.locationSize*N)*pe,fe)}else{if(re.isInstancedBufferAttribute){for(let ce=0;ce<Z.locationSize;ce++)u(Z.location+ce,re.meshPerAttribute);I.isInstancedMesh!==!0&&O._maxInstanceCount===void 0&&(O._maxInstanceCount=re.meshPerAttribute*re.count)}else for(let ce=0;ce<Z.locationSize;ce++)d(Z.location+ce);n.bindBuffer(n.ARRAY_BUFFER,te);for(let ce=0;ce<Z.locationSize;ce++)m(Z.location+ce,ge/Z.locationSize,ae,ie,ge*pe,ge/Z.locationSize*ce*pe,fe)}}else if(V!==void 0){let ie=V[Y];if(ie!==void 0)switch(ie.length){case 2:n.vertexAttrib2fv(Z.location,ie);break;case 3:n.vertexAttrib3fv(Z.location,ie);break;case 4:n.vertexAttrib4fv(Z.location,ie);break;default:n.vertexAttrib1fv(Z.location,ie)}}}}p()})(v,y,x,_),M!==null&&n.bindBuffer(n.ELEMENT_ARRAY_BUFFER,e.get(M).buffer))},reset:g,resetDefaultState:f,dispose:function(){g();for(let v in i){let y=i[v];for(let x in y){let _=y[x];for(let M in _)l(_[M].object),delete _[M];delete y[x]}delete i[v]}},releaseStatesOfGeometry:function(v){if(i[v.id]===void 0)return;let y=i[v.id];for(let x in y){let _=y[x];for(let M in _)l(_[M].object),delete _[M];delete y[x]}delete i[v.id]},releaseStatesOfProgram:function(v){for(let y in i){let x=i[y];if(x[v.id]===void 0)continue;let _=x[v.id];for(let M in _)l(_[M].object),delete _[M];delete x[v.id]}},initAttributes:h,enableAttribute:d,disableUnusedAttributes:p}}function ng(n,e,t){let i;function r(s,a,o){o!==0&&(n.drawArraysInstanced(i,s,a,o),t.update(a,i,o))}this.setMode=function(s){i=s},this.render=function(s,a){n.drawArrays(i,s,a),t.update(a,i,1)},this.renderInstances=r,this.renderMultiDraw=function(s,a,o){if(o===0)return;e.get("WEBGL_multi_draw").multiDrawArraysWEBGL(i,s,0,a,0,o);let l=0;for(let c=0;c<o;c++)l+=a[c];t.update(l,i,1)},this.renderMultiDrawInstances=function(s,a,o,l){if(o===0)return;let c=e.get("WEBGL_multi_draw");if(c===null)for(let h=0;h<s.length;h++)r(s[h],a[h],l[h]);else{c.multiDrawArraysInstancedWEBGL(i,s,0,a,0,l,0,o);let h=0;for(let d=0;d<o;d++)h+=a[d]*l[d];t.update(h,i,1)}}}function ig(n,e,t,i){let r;function s(u){if(u==="highp"){if(n.getShaderPrecisionFormat(n.VERTEX_SHADER,n.HIGH_FLOAT).precision>0&&n.getShaderPrecisionFormat(n.FRAGMENT_SHADER,n.HIGH_FLOAT).precision>0)return"highp";u="mediump"}return u==="mediump"&&n.getShaderPrecisionFormat(n.VERTEX_SHADER,n.MEDIUM_FLOAT).precision>0&&n.getShaderPrecisionFormat(n.FRAGMENT_SHADER,n.MEDIUM_FLOAT).precision>0?"mediump":"lowp"}let a=t.precision!==void 0?t.precision:"highp",o=s(a);o!==a&&(console.warn("THREE.WebGLRenderer:",a,"not supported, using",o,"instead."),a=o);let l=t.logarithmicDepthBuffer===!0,c=t.reverseDepthBuffer===!0&&e.has("EXT_clip_control"),h=n.getParameter(n.MAX_TEXTURE_IMAGE_UNITS),d=n.getParameter(n.MAX_VERTEX_TEXTURE_IMAGE_UNITS);return{isWebGL2:!0,getMaxAnisotropy:function(){if(r!==void 0)return r;if(e.has("EXT_texture_filter_anisotropic")===!0){let u=e.get("EXT_texture_filter_anisotropic");r=n.getParameter(u.MAX_TEXTURE_MAX_ANISOTROPY_EXT)}else r=0;return r},getMaxPrecision:s,textureFormatReadable:function(u){return u===Cn||i.convert(u)===n.getParameter(n.IMPLEMENTATION_COLOR_READ_FORMAT)},textureTypeReadable:function(u){let p=u===_s&&(e.has("EXT_color_buffer_half_float")||e.has("EXT_color_buffer_float"));return!(u!==li&&i.convert(u)!==n.getParameter(n.IMPLEMENTATION_COLOR_READ_TYPE)&&u!==Rn&&!p)},precision:a,logarithmicDepthBuffer:l,reverseDepthBuffer:c,maxTextures:h,maxVertexTextures:d,maxTextureSize:n.getParameter(n.MAX_TEXTURE_SIZE),maxCubemapSize:n.getParameter(n.MAX_CUBE_MAP_TEXTURE_SIZE),maxAttributes:n.getParameter(n.MAX_VERTEX_ATTRIBS),maxVertexUniforms:n.getParameter(n.MAX_VERTEX_UNIFORM_VECTORS),maxVaryings:n.getParameter(n.MAX_VARYING_VECTORS),maxFragmentUniforms:n.getParameter(n.MAX_FRAGMENT_UNIFORM_VECTORS),vertexTextures:d>0,maxSamples:n.getParameter(n.MAX_SAMPLES)}}function rg(n){let e=this,t=null,i=0,r=!1,s=!1,a=new kn,o=new Ie,l={value:null,needsUpdate:!1};function c(h,d,u,p){let m=h!==null?h.length:0,g=null;if(m!==0){if(g=l.value,p!==!0||g===null){let f=u+4*m,v=d.matrixWorldInverse;o.getNormalMatrix(v),(g===null||g.length<f)&&(g=new Float32Array(f));for(let y=0,x=u;y!==m;++y,x+=4)a.copy(h[y]).applyMatrix4(v,o),a.normal.toArray(g,x),g[x+3]=a.constant}l.value=g,l.needsUpdate=!0}return e.numPlanes=m,e.numIntersection=0,g}this.uniform=l,this.numPlanes=0,this.numIntersection=0,this.init=function(h,d){let u=h.length!==0||d||i!==0||r;return r=d,i=h.length,u},this.beginShadows=function(){s=!0,c(null)},this.endShadows=function(){s=!1},this.setGlobalState=function(h,d){t=c(h,d,0)},this.setState=function(h,d,u){let p=h.clippingPlanes,m=h.clipIntersection,g=h.clipShadows,f=n.get(h);if(!r||p===null||p.length===0||s&&!g)s?c(null):(function(){l.value!==t&&(l.value=t,l.needsUpdate=i>0),e.numPlanes=i,e.numIntersection=0})();else{let v=s?0:i,y=4*v,x=f.clippingState||null;l.value=x,x=c(p,d,y,u);for(let _=0;_!==y;++_)x[_]=t[_];f.clippingState=x,this.numIntersection=m?this.numPlanes:0,this.numPlanes+=v}}}function sg(n){let e=new WeakMap;function t(r,s){return s===Tl?r.mapping=gr:s===El&&(r.mapping=vr),r}function i(r){let s=r.target;s.removeEventListener("dispose",i);let a=e.get(s);a!==void 0&&(e.delete(s),a.dispose())}return{get:function(r){if(r&&r.isTexture){let s=r.mapping;if(s===Tl||s===El){if(e.has(r))return t(e.get(r).texture,r.mapping);{let a=r.image;if(a&&a.height>0){let o=new ac(a.height);return o.fromEquirectangularTexture(n,r),e.set(r,o),r.addEventListener("dispose",i),t(o.texture,r.mapping)}return null}}}return r},dispose:function(){e=new WeakMap}}}var Oa=class extends ls{constructor(e=-1,t=1,i=1,r=-1,s=.1,a=2e3){super(),this.isOrthographicCamera=!0,this.type="OrthographicCamera",this.zoom=1,this.view=null,this.left=e,this.right=t,this.top=i,this.bottom=r,this.near=s,this.far=a,this.updateProjectionMatrix()}copy(e,t){return super.copy(e,t),this.left=e.left,this.right=e.right,this.top=e.top,this.bottom=e.bottom,this.near=e.near,this.far=e.far,this.zoom=e.zoom,this.view=e.view===null?null:Object.assign({},e.view),this}setViewOffset(e,t,i,r,s,a){this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=e,this.view.fullHeight=t,this.view.offsetX=i,this.view.offsetY=r,this.view.width=s,this.view.height=a,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){let e=(this.right-this.left)/(2*this.zoom),t=(this.top-this.bottom)/(2*this.zoom),i=(this.right+this.left)/2,r=(this.top+this.bottom)/2,s=i-e,a=i+e,o=r+t,l=r-t;if(this.view!==null&&this.view.enabled){let c=(this.right-this.left)/this.view.fullWidth/this.zoom,h=(this.top-this.bottom)/this.view.fullHeight/this.zoom;s+=c*this.view.offsetX,a=s+c*this.view.width,o-=h*this.view.offsetY,l=o-h*this.view.height}this.projectionMatrix.makeOrthographic(s,a,o,l,this.near,this.far,this.coordinateSystem),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(e){let t=super.toJSON(e);return t.object.zoom=this.zoom,t.object.left=this.left,t.object.right=this.right,t.object.top=this.top,t.object.bottom=this.bottom,t.object.near=this.near,t.object.far=this.far,this.view!==null&&(t.object.view=Object.assign({},this.view)),t}},td=[.125,.215,.35,.446,.526,.582],jr=20,ll=new Oa,nd=new Me,cl=null,hl=0,ul=0,dl=!1,wi=(1+Math.sqrt(5))/2,sr=1/wi,id=[new b(-wi,sr,0),new b(wi,sr,0),new b(-sr,0,wi),new b(sr,0,wi),new b(0,wi,-sr),new b(0,wi,sr),new b(-1,1,-1),new b(1,1,-1),new b(-1,1,1),new b(1,1,1)],za=class{constructor(e){this._renderer=e,this._pingPongRenderTarget=null,this._lodMax=0,this._cubeSize=0,this._lodPlanes=[],this._sizeLods=[],this._sigmas=[],this._blurMaterial=null,this._cubemapMaterial=null,this._equirectMaterial=null,this._compileMaterial(this._blurMaterial)}fromScene(e,t=0,i=.1,r=100){cl=this._renderer.getRenderTarget(),hl=this._renderer.getActiveCubeFace(),ul=this._renderer.getActiveMipmapLevel(),dl=this._renderer.xr.enabled,this._renderer.xr.enabled=!1,this._setSize(256);let s=this._allocateTargets();return s.depthBuffer=!0,this._sceneToCubeUV(e,i,r,s),t>0&&this._blur(s,0,0,t),this._applyPMREM(s),this._cleanup(s),s}fromEquirectangular(e,t=null){return this._fromTexture(e,t)}fromCubemap(e,t=null){return this._fromTexture(e,t)}compileCubemapShader(){this._cubemapMaterial===null&&(this._cubemapMaterial=ad(),this._compileMaterial(this._cubemapMaterial))}compileEquirectangularShader(){this._equirectMaterial===null&&(this._equirectMaterial=sd(),this._compileMaterial(this._equirectMaterial))}dispose(){this._dispose(),this._cubemapMaterial!==null&&this._cubemapMaterial.dispose(),this._equirectMaterial!==null&&this._equirectMaterial.dispose()}_setSize(e){this._lodMax=Math.floor(Math.log2(e)),this._cubeSize=Math.pow(2,this._lodMax)}_dispose(){this._blurMaterial!==null&&this._blurMaterial.dispose(),this._pingPongRenderTarget!==null&&this._pingPongRenderTarget.dispose();for(let e=0;e<this._lodPlanes.length;e++)this._lodPlanes[e].dispose()}_cleanup(e){this._renderer.setRenderTarget(cl,hl,ul),this._renderer.xr.enabled=dl,e.scissorTest=!1,oa(e,0,0,e.width,e.height)}_fromTexture(e,t){e.mapping===gr||e.mapping===vr?this._setSize(e.image.length===0?16:e.image[0].width||e.image[0].image.width):this._setSize(e.image.width/4),cl=this._renderer.getRenderTarget(),hl=this._renderer.getActiveCubeFace(),ul=this._renderer.getActiveMipmapLevel(),dl=this._renderer.xr.enabled,this._renderer.xr.enabled=!1;let i=t||this._allocateTargets();return this._textureToCubeUV(e,i),this._applyPMREM(i),this._cleanup(i),i}_allocateTargets(){let e=3*Math.max(this._cubeSize,112),t=4*this._cubeSize,i={magFilter:Gn,minFilter:Gn,generateMipmaps:!1,type:_s,format:Cn,colorSpace:Ar,depthBuffer:!1},r=rd(e,t,i);if(this._pingPongRenderTarget===null||this._pingPongRenderTarget.width!==e||this._pingPongRenderTarget.height!==t){this._pingPongRenderTarget!==null&&this._dispose(),this._pingPongRenderTarget=rd(e,t,i);let{_lodMax:s}=this;({sizeLods:this._sizeLods,lodPlanes:this._lodPlanes,sigmas:this._sigmas}=(function(a){let o=[],l=[],c=[],h=a,d=a-4+1+td.length;for(let u=0;u<d;u++){let p=Math.pow(2,h);l.push(p);let m=1/p;u>a-4?m=td[u-a+4-1]:u===0&&(m=0),c.push(m);let g=1/(p-2),f=-g,v=1+g,y=[f,f,v,f,v,v,f,f,v,v,f,v],x=6,_=6,M=3,T=2,C=1,I=new Float32Array(M*_*x),D=new Float32Array(T*_*x),B=new Float32Array(C*_*x);for(let z=0;z<x;z++){let X=z%3*2/3-1,V=z>2?0:-1,Y=[X,V,0,X+2/3,V,0,X+2/3,V+1,0,X,V,0,X+2/3,V+1,0,X,V+1,0];I.set(Y,M*_*z),D.set(y,T*_*z);let Z=[z,z,z,z,z,z];B.set(Z,C*_*z)}let O=new We;O.setAttribute("position",new $e(I,M)),O.setAttribute("uv",new $e(D,T)),O.setAttribute("faceIndex",new $e(B,C)),o.push(O),h>4&&h--}return{lodPlanes:o,sizeLods:l,sigmas:c}})(s)),this._blurMaterial=(function(a,o,l){let c=new Float32Array(jr),h=new b(0,1,0);return new Dt({name:"SphericalGaussianBlur",defines:{n:jr,CUBEUV_TEXEL_WIDTH:1/o,CUBEUV_TEXEL_HEIGHT:1/l,CUBEUV_MAX_MIP:`${a}.0`},uniforms:{envMap:{value:null},samples:{value:1},weights:{value:c},latitudinal:{value:!1},dTheta:{value:0},mipInt:{value:0},poleAxis:{value:h}},vertexShader:sh(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;
			uniform int samples;
			uniform float weights[ n ];
			uniform bool latitudinal;
			uniform float dTheta;
			uniform float mipInt;
			uniform vec3 poleAxis;

			#define ENVMAP_TYPE_CUBE_UV
			#include <cube_uv_reflection_fragment>

			vec3 getSample( float theta, vec3 axis ) {

				float cosTheta = cos( theta );
				// Rodrigues' axis-angle rotation
				vec3 sampleDirection = vOutputDirection * cosTheta
					+ cross( axis, vOutputDirection ) * sin( theta )
					+ axis * dot( axis, vOutputDirection ) * ( 1.0 - cosTheta );

				return bilinearCubeUV( envMap, sampleDirection, mipInt );

			}

			void main() {

				vec3 axis = latitudinal ? poleAxis : cross( poleAxis, vOutputDirection );

				if ( all( equal( axis, vec3( 0.0 ) ) ) ) {

					axis = vec3( vOutputDirection.z, 0.0, - vOutputDirection.x );

				}

				axis = normalize( axis );

				gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 );
				gl_FragColor.rgb += weights[ 0 ] * getSample( 0.0, axis );

				for ( int i = 1; i < n; i++ ) {

					if ( i >= samples ) {

						break;

					}

					float theta = dTheta * float( i );
					gl_FragColor.rgb += weights[ i ] * getSample( -1.0 * theta, axis );
					gl_FragColor.rgb += weights[ i ] * getSample( theta, axis );

				}

			}
		`,blending:0,depthTest:!1,depthWrite:!1})})(s,e,t)}return r}_compileMaterial(e){let t=new oe(this._lodPlanes[0],e);this._renderer.compile(t,ll)}_sceneToCubeUV(e,t,i,r){let s=new Ut(90,1,t,i),a=[1,-1,1,1,1,1],o=[1,1,1,-1,-1,-1],l=this._renderer,c=l.autoClear,h=l.toneMapping;l.getClearColor(nd),l.toneMapping=0,l.autoClear=!1;let d=new nt({name:"PMREM.Background",side:1,depthWrite:!1,depthTest:!1}),u=new oe(new ut,d),p=!1,m=e.background;m?m.isColor&&(d.color.copy(m),e.background=null,p=!0):(d.color.copy(nd),p=!0);for(let g=0;g<6;g++){let f=g%3;f===0?(s.up.set(0,a[g],0),s.lookAt(o[g],0,0)):f===1?(s.up.set(0,0,a[g]),s.lookAt(0,o[g],0)):(s.up.set(0,a[g],0),s.lookAt(0,0,o[g]));let v=this._cubeSize;oa(r,f*v,g>2?v:0,v,v),l.setRenderTarget(r),p&&l.render(u,s),l.render(e,s)}u.geometry.dispose(),u.material.dispose(),l.toneMapping=h,l.autoClear=c,e.background=m}_textureToCubeUV(e,t){let i=this._renderer,r=e.mapping===gr||e.mapping===vr;r?(this._cubemapMaterial===null&&(this._cubemapMaterial=ad()),this._cubemapMaterial.uniforms.flipEnvMap.value=e.isRenderTargetTexture===!1?-1:1):this._equirectMaterial===null&&(this._equirectMaterial=sd());let s=r?this._cubemapMaterial:this._equirectMaterial,a=new oe(this._lodPlanes[0],s);s.uniforms.envMap.value=e;let o=this._cubeSize;oa(t,0,0,3*o,2*o),i.setRenderTarget(t),i.render(a,ll)}_applyPMREM(e){let t=this._renderer,i=t.autoClear;t.autoClear=!1;let r=this._lodPlanes.length;for(let s=1;s<r;s++){let a=Math.sqrt(this._sigmas[s]*this._sigmas[s]-this._sigmas[s-1]*this._sigmas[s-1]),o=id[(r-s-1)%id.length];this._blur(e,s-1,s,a,o)}t.autoClear=i}_blur(e,t,i,r,s){let a=this._pingPongRenderTarget;this._halfBlur(e,a,t,i,r,"latitudinal",s),this._halfBlur(a,e,i,i,r,"longitudinal",s)}_halfBlur(e,t,i,r,s,a,o){let l=this._renderer,c=this._blurMaterial;a!=="latitudinal"&&a!=="longitudinal"&&console.error("blur direction must be either latitudinal or longitudinal!");let h=new oe(this._lodPlanes[r],c),d=c.uniforms,u=this._sizeLods[i]-1,p=isFinite(s)?Math.PI/(2*u):2*Math.PI/39,m=s/p,g=isFinite(s)?1+Math.floor(3*m):jr;g>jr&&console.warn(`sigmaRadians, ${s}, is too large and will clip, as it requested ${g} samples when the maximum is set to 20`);let f=[],v=0;for(let _=0;_<jr;++_){let M=_/m,T=Math.exp(-M*M/2);f.push(T),_===0?v+=T:_<g&&(v+=2*T)}for(let _=0;_<f.length;_++)f[_]=f[_]/v;d.envMap.value=e.texture,d.samples.value=g,d.weights.value=f,d.latitudinal.value=a==="latitudinal",o&&(d.poleAxis.value=o);let{_lodMax:y}=this;d.dTheta.value=p,d.mipInt.value=y-i;let x=this._sizeLods[r];oa(t,3*x*(r>y-4?r-y+4:0),4*(this._cubeSize-x),3*x,2*x),l.setRenderTarget(t),l.render(h,ll)}};function rd(n,e,t){let i=new jn(n,e,t);return i.texture.mapping=ro,i.texture.name="PMREM.cubeUv",i.scissorTest=!0,i}function oa(n,e,t,i,r){n.viewport.set(e,t,i,r),n.scissor.set(e,t,i,r)}function sd(){return new Dt({name:"EquirectangularToCubeUV",uniforms:{envMap:{value:null}},vertexShader:sh(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;

			#include <common>

			void main() {

				vec3 outputDirection = normalize( vOutputDirection );
				vec2 uv = equirectUv( outputDirection );

				gl_FragColor = vec4( texture2D ( envMap, uv ).rgb, 1.0 );

			}
		`,blending:0,depthTest:!1,depthWrite:!1})}function ad(){return new Dt({name:"CubemapToCubeUV",uniforms:{envMap:{value:null},flipEnvMap:{value:-1}},vertexShader:sh(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			uniform float flipEnvMap;

			varying vec3 vOutputDirection;

			uniform samplerCube envMap;

			void main() {

				gl_FragColor = textureCube( envMap, vec3( flipEnvMap * vOutputDirection.x, vOutputDirection.yz ) );

			}
		`,blending:0,depthTest:!1,depthWrite:!1})}function sh(){return`

		precision mediump float;
		precision mediump int;

		attribute float faceIndex;

		varying vec3 vOutputDirection;

		// RH coordinate system; PMREM face-indexing convention
		vec3 getDirection( vec2 uv, float face ) {

			uv = 2.0 * uv - 1.0;

			vec3 direction = vec3( uv, 1.0 );

			if ( face == 0.0 ) {

				direction = direction.zyx; // ( 1, v, u ) pos x

			} else if ( face == 1.0 ) {

				direction = direction.xzy;
				direction.xz *= -1.0; // ( -u, 1, -v ) pos y

			} else if ( face == 2.0 ) {

				direction.x *= -1.0; // ( -u, v, 1 ) pos z

			} else if ( face == 3.0 ) {

				direction = direction.zyx;
				direction.xz *= -1.0; // ( -1, v, -u ) neg x

			} else if ( face == 4.0 ) {

				direction = direction.xzy;
				direction.xy *= -1.0; // ( -u, -1, v ) neg y

			} else if ( face == 5.0 ) {

				direction.z *= -1.0; // ( u, v, -1 ) neg z

			}

			return direction;

		}

		void main() {

			vOutputDirection = getDirection( uv, faceIndex );
			gl_Position = vec4( position, 1.0 );

		}
	`}function ag(n){let e=new WeakMap,t=null;function i(r){let s=r.target;s.removeEventListener("dispose",i);let a=e.get(s);a!==void 0&&(e.delete(s),a.dispose())}return{get:function(r){if(r&&r.isTexture){let s=r.mapping,a=s===Tl||s===El,o=s===gr||s===vr;if(a||o){let l=e.get(r),c=l!==void 0?l.texture.pmremVersion:0;if(r.isRenderTargetTexture&&r.pmremVersion!==c)return t===null&&(t=new za(n)),l=a?t.fromEquirectangular(r,l):t.fromCubemap(r,l),l.texture.pmremVersion=r.pmremVersion,e.set(r,l),l.texture;if(l!==void 0)return l.texture;{let h=r.image;return a&&h&&h.height>0||o&&h&&(function(d){let u=0,p=6;for(let m=0;m<p;m++)d[m]!==void 0&&u++;return u===p})(h)?(t===null&&(t=new za(n)),l=a?t.fromEquirectangular(r):t.fromCubemap(r),l.texture.pmremVersion=r.pmremVersion,e.set(r,l),r.addEventListener("dispose",i),l.texture):null}}}return r},dispose:function(){e=new WeakMap,t!==null&&(t.dispose(),t=null)}}}function og(n){let e={};function t(i){if(e[i]!==void 0)return e[i];let r;switch(i){case"WEBGL_depth_texture":r=n.getExtension("WEBGL_depth_texture")||n.getExtension("MOZ_WEBGL_depth_texture")||n.getExtension("WEBKIT_WEBGL_depth_texture");break;case"EXT_texture_filter_anisotropic":r=n.getExtension("EXT_texture_filter_anisotropic")||n.getExtension("MOZ_EXT_texture_filter_anisotropic")||n.getExtension("WEBKIT_EXT_texture_filter_anisotropic");break;case"WEBGL_compressed_texture_s3tc":r=n.getExtension("WEBGL_compressed_texture_s3tc")||n.getExtension("MOZ_WEBGL_compressed_texture_s3tc")||n.getExtension("WEBKIT_WEBGL_compressed_texture_s3tc");break;case"WEBGL_compressed_texture_pvrtc":r=n.getExtension("WEBGL_compressed_texture_pvrtc")||n.getExtension("WEBKIT_WEBGL_compressed_texture_pvrtc");break;default:r=n.getExtension(i)}return e[i]=r,r}return{has:function(i){return t(i)!==null},init:function(){t("EXT_color_buffer_float"),t("WEBGL_clip_cull_distance"),t("OES_texture_float_linear"),t("EXT_color_buffer_half_float"),t("WEBGL_multisampled_render_to_texture"),t("WEBGL_render_shared_exponent")},get:function(i){let r=t(i);return r===null&&es("THREE.WebGLRenderer: "+i+" extension not supported."),r}}}function lg(n,e,t,i){let r={},s=new WeakMap;function a(l){let c=l.target;c.index!==null&&e.remove(c.index);for(let d in c.attributes)e.remove(c.attributes[d]);for(let d in c.morphAttributes){let u=c.morphAttributes[d];for(let p=0,m=u.length;p<m;p++)e.remove(u[p])}c.removeEventListener("dispose",a),delete r[c.id];let h=s.get(c);h&&(e.remove(h),s.delete(c)),i.releaseStatesOfGeometry(c),c.isInstancedBufferGeometry===!0&&delete c._maxInstanceCount,t.memory.geometries--}function o(l){let c=[],h=l.index,d=l.attributes.position,u=0;if(h!==null){let g=h.array;u=h.version;for(let f=0,v=g.length;f<v;f+=3){let y=g[f+0],x=g[f+1],_=g[f+2];c.push(y,x,x,_,_,y)}}else{if(d===void 0)return;{let g=d.array;u=d.version;for(let f=0,v=g.length/3-1;f<v;f+=3){let y=f+0,x=f+1,_=f+2;c.push(y,x,x,_,_,y)}}}let p=new(tp(c)?Da:Ua)(c,1);p.version=u;let m=s.get(l);m&&e.remove(m),s.set(l,p)}return{get:function(l,c){return r[c.id]===!0||(c.addEventListener("dispose",a),r[c.id]=!0,t.memory.geometries++),c},update:function(l){let c=l.attributes;for(let d in c)e.update(c[d],n.ARRAY_BUFFER);let h=l.morphAttributes;for(let d in h){let u=h[d];for(let p=0,m=u.length;p<m;p++)e.update(u[p],n.ARRAY_BUFFER)}},getWireframeAttribute:function(l){let c=s.get(l);if(c){let h=l.index;h!==null&&c.version<h.version&&o(l)}else o(l);return s.get(l)}}}function cg(n,e,t){let i,r,s;function a(o,l,c){c!==0&&(n.drawElementsInstanced(i,l,r,o*s,c),t.update(l,i,c))}this.setMode=function(o){i=o},this.setIndex=function(o){r=o.type,s=o.bytesPerElement},this.render=function(o,l){n.drawElements(i,l,r,o*s),t.update(l,i,1)},this.renderInstances=a,this.renderMultiDraw=function(o,l,c){if(c===0)return;e.get("WEBGL_multi_draw").multiDrawElementsWEBGL(i,l,0,r,o,0,c);let h=0;for(let d=0;d<c;d++)h+=l[d];t.update(h,i,1)},this.renderMultiDrawInstances=function(o,l,c,h){if(c===0)return;let d=e.get("WEBGL_multi_draw");if(d===null)for(let u=0;u<o.length;u++)a(o[u]/s,l[u],h[u]);else{d.multiDrawElementsInstancedWEBGL(i,l,0,r,o,0,h,0,c);let u=0;for(let p=0;p<c;p++)u+=l[p]*h[p];t.update(u,i,1)}}}function hg(n){let e={frame:0,calls:0,triangles:0,points:0,lines:0};return{memory:{geometries:0,textures:0},render:e,programs:null,autoReset:!0,reset:function(){e.calls=0,e.triangles=0,e.points=0,e.lines=0},update:function(t,i,r){switch(e.calls++,i){case n.TRIANGLES:e.triangles+=r*(t/3);break;case n.LINES:e.lines+=r*(t/2);break;case n.LINE_STRIP:e.lines+=r*(t-1);break;case n.LINE_LOOP:e.lines+=r*t;break;case n.POINTS:e.points+=r*t;break;default:console.error("THREE.WebGLInfo: Unknown draw mode:",i)}}}}function ug(n,e,t){let i=new WeakMap,r=new Ye;return{update:function(s,a,o){let l=s.morphTargetInfluences,c=a.morphAttributes.position||a.morphAttributes.normal||a.morphAttributes.color,h=c!==void 0?c.length:0,d=i.get(a);if(d===void 0||d.count!==h){let I=function(){T.dispose(),i.delete(a),a.removeEventListener("dispose",I)};d!==void 0&&d.texture.dispose();let u=a.morphAttributes.position!==void 0,p=a.morphAttributes.normal!==void 0,m=a.morphAttributes.color!==void 0,g=a.morphAttributes.position||[],f=a.morphAttributes.normal||[],v=a.morphAttributes.color||[],y=0;u===!0&&(y=1),p===!0&&(y=2),m===!0&&(y=3);let x=a.attributes.position.count*y,_=1;x>e.maxTextureSize&&(_=Math.ceil(x/e.maxTextureSize),x=e.maxTextureSize);let M=new Float32Array(x*_*4*h),T=new La(M,x,_,h);T.type=Rn,T.needsUpdate=!0;let C=4*y;for(let D=0;D<h;D++){let B=g[D],O=f[D],z=v[D],X=x*_*4*D;for(let V=0;V<B.count;V++){let Y=V*C;u===!0&&(r.fromBufferAttribute(B,V),M[X+Y+0]=r.x,M[X+Y+1]=r.y,M[X+Y+2]=r.z,M[X+Y+3]=0),p===!0&&(r.fromBufferAttribute(O,V),M[X+Y+4]=r.x,M[X+Y+5]=r.y,M[X+Y+6]=r.z,M[X+Y+7]=0),m===!0&&(r.fromBufferAttribute(z,V),M[X+Y+8]=r.x,M[X+Y+9]=r.y,M[X+Y+10]=r.z,M[X+Y+11]=z.itemSize===4?r.w:1)}}d={count:h,texture:T,size:new ne(x,_)},i.set(a,d),a.addEventListener("dispose",I)}if(s.isInstancedMesh===!0&&s.morphTexture!==null)o.getUniforms().setValue(n,"morphTexture",s.morphTexture,t);else{let u=0;for(let m=0;m<l.length;m++)u+=l[m];let p=a.morphTargetsRelative?1:1-u;o.getUniforms().setValue(n,"morphTargetBaseInfluence",p),o.getUniforms().setValue(n,"morphTargetInfluences",l)}o.getUniforms().setValue(n,"morphTargetsTexture",d.texture,t),o.getUniforms().setValue(n,"morphTargetsTextureSize",d.size)}}}function dg(n,e,t,i){let r=new WeakMap;function s(a){let o=a.target;o.removeEventListener("dispose",s),t.remove(o.instanceMatrix),o.instanceColor!==null&&t.remove(o.instanceColor)}return{update:function(a){let o=i.render.frame,l=a.geometry,c=e.get(a,l);if(r.get(c)!==o&&(e.update(c),r.set(c,o)),a.isInstancedMesh&&(a.hasEventListener("dispose",s)===!1&&a.addEventListener("dispose",s),r.get(a)!==o&&(t.update(a.instanceMatrix,n.ARRAY_BUFFER),a.instanceColor!==null&&t.update(a.instanceColor,n.ARRAY_BUFFER),r.set(a,o))),a.isSkinnedMesh){let h=a.skeleton;r.get(h)!==o&&(h.update(),r.set(h,o))}return c},dispose:function(){r=new WeakMap}}}var Fa=class extends Gt{constructor(e,t,i,r,s,a,o,l,c,h=1026){if(h!==as&&h!==xr)throw new Error("DepthTexture format must be either THREE.DepthFormat or THREE.DepthStencilFormat");i===void 0&&h===as&&(i=Pi),i===void 0&&h===xr&&(i=yr),super(null,r,s,a,o,l,h,i,c),this.isDepthTexture=!0,this.image={width:e,height:t},this.magFilter=o!==void 0?o:Kt,this.minFilter=l!==void 0?l:Kt,this.flipY=!1,this.generateMipmaps=!1,this.compareFunction=null}copy(e){return super.copy(e),this.compareFunction=e.compareFunction,this}toJSON(e){let t=super.toJSON(e);return this.compareFunction!==null&&(t.compareFunction=this.compareFunction),t}},sp=new Gt,od=new Fa(1,1),ap=new La,op=new rc,lp=new Na,ld=[],cd=[],hd=new Float32Array(16),ud=new Float32Array(9),dd=new Float32Array(4);function Rr(n,e,t){let i=n[0];if(i<=0||i>0)return n;let r=e*t,s=ld[r];if(s===void 0&&(s=new Float32Array(r),ld[r]=s),e!==0){i.toArray(s,0);for(let a=1,o=0;a!==e;++a)o+=t,n[a].toArray(s,o)}return s}function _t(n,e){if(n.length!==e.length)return!1;for(let t=0,i=n.length;t<i;t++)if(n[t]!==e[t])return!1;return!0}function Mt(n,e){for(let t=0,i=e.length;t<i;t++)n[t]=e[t]}function ao(n,e){let t=cd[e];t===void 0&&(t=new Int32Array(e),cd[e]=t);for(let i=0;i!==e;++i)t[i]=n.allocateTextureUnit();return t}function pg(n,e){let t=this.cache;t[0]!==e&&(n.uniform1f(this.addr,e),t[0]=e)}function fg(n,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y||(n.uniform2f(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(_t(t,e))return;n.uniform2fv(this.addr,e),Mt(t,e)}}function mg(n,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z||(n.uniform3f(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else if(e.r!==void 0)t[0]===e.r&&t[1]===e.g&&t[2]===e.b||(n.uniform3f(this.addr,e.r,e.g,e.b),t[0]=e.r,t[1]=e.g,t[2]=e.b);else{if(_t(t,e))return;n.uniform3fv(this.addr,e),Mt(t,e)}}function gg(n,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z&&t[3]===e.w||(n.uniform4f(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(_t(t,e))return;n.uniform4fv(this.addr,e),Mt(t,e)}}function vg(n,e){let t=this.cache,i=e.elements;if(i===void 0){if(_t(t,e))return;n.uniformMatrix2fv(this.addr,!1,e),Mt(t,e)}else{if(_t(t,i))return;dd.set(i),n.uniformMatrix2fv(this.addr,!1,dd),Mt(t,i)}}function yg(n,e){let t=this.cache,i=e.elements;if(i===void 0){if(_t(t,e))return;n.uniformMatrix3fv(this.addr,!1,e),Mt(t,e)}else{if(_t(t,i))return;ud.set(i),n.uniformMatrix3fv(this.addr,!1,ud),Mt(t,i)}}function xg(n,e){let t=this.cache,i=e.elements;if(i===void 0){if(_t(t,e))return;n.uniformMatrix4fv(this.addr,!1,e),Mt(t,e)}else{if(_t(t,i))return;hd.set(i),n.uniformMatrix4fv(this.addr,!1,hd),Mt(t,i)}}function _g(n,e){let t=this.cache;t[0]!==e&&(n.uniform1i(this.addr,e),t[0]=e)}function Mg(n,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y||(n.uniform2i(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(_t(t,e))return;n.uniform2iv(this.addr,e),Mt(t,e)}}function bg(n,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z||(n.uniform3i(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else{if(_t(t,e))return;n.uniform3iv(this.addr,e),Mt(t,e)}}function Sg(n,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z&&t[3]===e.w||(n.uniform4i(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(_t(t,e))return;n.uniform4iv(this.addr,e),Mt(t,e)}}function Tg(n,e){let t=this.cache;t[0]!==e&&(n.uniform1ui(this.addr,e),t[0]=e)}function Eg(n,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y||(n.uniform2ui(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(_t(t,e))return;n.uniform2uiv(this.addr,e),Mt(t,e)}}function wg(n,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z||(n.uniform3ui(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else{if(_t(t,e))return;n.uniform3uiv(this.addr,e),Mt(t,e)}}function Ag(n,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z&&t[3]===e.w||(n.uniform4ui(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(_t(t,e))return;n.uniform4uiv(this.addr,e),Mt(t,e)}}function Rg(n,e,t){let i=this.cache,r=t.allocateTextureUnit(),s;i[0]!==r&&(n.uniform1i(this.addr,r),i[0]=r),this.type===n.SAMPLER_2D_SHADOW?(od.compareFunction=515,s=od):s=sp,t.setTexture2D(e||s,r)}function Cg(n,e,t){let i=this.cache,r=t.allocateTextureUnit();i[0]!==r&&(n.uniform1i(this.addr,r),i[0]=r),t.setTexture3D(e||op,r)}function Pg(n,e,t){let i=this.cache,r=t.allocateTextureUnit();i[0]!==r&&(n.uniform1i(this.addr,r),i[0]=r),t.setTextureCube(e||lp,r)}function Ig(n,e,t){let i=this.cache,r=t.allocateTextureUnit();i[0]!==r&&(n.uniform1i(this.addr,r),i[0]=r),t.setTexture2DArray(e||ap,r)}function Lg(n,e){n.uniform1fv(this.addr,e)}function Ug(n,e){let t=Rr(e,this.size,2);n.uniform2fv(this.addr,t)}function Dg(n,e){let t=Rr(e,this.size,3);n.uniform3fv(this.addr,t)}function Ng(n,e){let t=Rr(e,this.size,4);n.uniform4fv(this.addr,t)}function Og(n,e){let t=Rr(e,this.size,4);n.uniformMatrix2fv(this.addr,!1,t)}function zg(n,e){let t=Rr(e,this.size,9);n.uniformMatrix3fv(this.addr,!1,t)}function Fg(n,e){let t=Rr(e,this.size,16);n.uniformMatrix4fv(this.addr,!1,t)}function Bg(n,e){n.uniform1iv(this.addr,e)}function kg(n,e){n.uniform2iv(this.addr,e)}function Hg(n,e){n.uniform3iv(this.addr,e)}function Gg(n,e){n.uniform4iv(this.addr,e)}function Vg(n,e){n.uniform1uiv(this.addr,e)}function Wg(n,e){n.uniform2uiv(this.addr,e)}function Xg(n,e){n.uniform3uiv(this.addr,e)}function jg(n,e){n.uniform4uiv(this.addr,e)}function qg(n,e,t){let i=this.cache,r=e.length,s=ao(t,r);_t(i,s)||(n.uniform1iv(this.addr,s),Mt(i,s));for(let a=0;a!==r;++a)t.setTexture2D(e[a]||sp,s[a])}function Yg(n,e,t){let i=this.cache,r=e.length,s=ao(t,r);_t(i,s)||(n.uniform1iv(this.addr,s),Mt(i,s));for(let a=0;a!==r;++a)t.setTexture3D(e[a]||op,s[a])}function $g(n,e,t){let i=this.cache,r=e.length,s=ao(t,r);_t(i,s)||(n.uniform1iv(this.addr,s),Mt(i,s));for(let a=0;a!==r;++a)t.setTextureCube(e[a]||lp,s[a])}function Kg(n,e,t){let i=this.cache,r=e.length,s=ao(t,r);_t(i,s)||(n.uniform1iv(this.addr,s),Mt(i,s));for(let a=0;a!==r;++a)t.setTexture2DArray(e[a]||ap,s[a])}var oc=class{constructor(e,t,i){this.id=e,this.addr=i,this.cache=[],this.type=t.type,this.setValue=(function(r){switch(r){case 5126:return pg;case 35664:return fg;case 35665:return mg;case 35666:return gg;case 35674:return vg;case 35675:return yg;case 35676:return xg;case 5124:case 35670:return _g;case 35667:case 35671:return Mg;case 35668:case 35672:return bg;case 35669:case 35673:return Sg;case 5125:return Tg;case 36294:return Eg;case 36295:return wg;case 36296:return Ag;case 35678:case 36198:case 36298:case 36306:case 35682:return Rg;case 35679:case 36299:case 36307:return Cg;case 35680:case 36300:case 36308:case 36293:return Pg;case 36289:case 36303:case 36311:case 36292:return Ig}})(t.type)}},lc=class{constructor(e,t,i){this.id=e,this.addr=i,this.cache=[],this.type=t.type,this.size=t.size,this.setValue=(function(r){switch(r){case 5126:return Lg;case 35664:return Ug;case 35665:return Dg;case 35666:return Ng;case 35674:return Og;case 35675:return zg;case 35676:return Fg;case 5124:case 35670:return Bg;case 35667:case 35671:return kg;case 35668:case 35672:return Hg;case 35669:case 35673:return Gg;case 5125:return Vg;case 36294:return Wg;case 36295:return Xg;case 36296:return jg;case 35678:case 36198:case 36298:case 36306:case 35682:return qg;case 35679:case 36299:case 36307:return Yg;case 35680:case 36300:case 36308:case 36293:return $g;case 36289:case 36303:case 36311:case 36292:return Kg}})(t.type)}},cc=class{constructor(e){this.id=e,this.seq=[],this.map={}}setValue(e,t,i){let r=this.seq;for(let s=0,a=r.length;s!==a;++s){let o=r[s];o.setValue(e,t[o.id],i)}}},pl=/(\w+)(\])?(\[|\.)?/g;function pd(n,e){n.seq.push(e),n.map[e.id]=e}function Zg(n,e,t){let i=n.name,r=i.length;for(pl.lastIndex=0;;){let s=pl.exec(i),a=pl.lastIndex,o=s[1],l=s[2]==="]",c=s[3];if(l&&(o|=0),c===void 0||c==="["&&a+2===r){pd(t,c===void 0?new oc(o,n,e):new lc(o,n,e));break}{let h=t.map[o];h===void 0&&(h=new cc(o),pd(t,h)),t=h}}}var mr=class{constructor(e,t){this.seq=[],this.map={};let i=e.getProgramParameter(t,e.ACTIVE_UNIFORMS);for(let r=0;r<i;++r){let s=e.getActiveUniform(t,r);Zg(s,e.getUniformLocation(t,s.name),this)}}setValue(e,t,i,r){let s=this.map[t];s!==void 0&&s.setValue(e,i,r)}setOptional(e,t,i){let r=t[i];r!==void 0&&this.setValue(e,i,r)}static upload(e,t,i,r){for(let s=0,a=t.length;s!==a;++s){let o=t[s],l=i[o.id];l.needsUpdate!==!1&&o.setValue(e,l.value,r)}}static seqWithValue(e,t){let i=[];for(let r=0,s=e.length;r!==s;++r){let a=e[r];a.id in t&&i.push(a)}return i}};function fd(n,e,t){let i=n.createShader(e);return n.shaderSource(i,t),n.compileShader(i),i}var Jg=0,md=new Ie;function gd(n,e,t){let i=n.getShaderParameter(e,n.COMPILE_STATUS),r=n.getShaderInfoLog(e).trim();if(i&&r==="")return"";let s=/ERROR: 0:(\d+)/.exec(r);if(s){let a=parseInt(s[1]);return t.toUpperCase()+`

`+r+`

`+(function(o,l){let c=o.split(`
`),h=[],d=Math.max(l-6,0),u=Math.min(l+6,c.length);for(let p=d;p<u;p++){let m=p+1;h.push(`${m===l?">":" "} ${m}: ${c[p]}`)}return h.join(`
`)})(n.getShaderSource(e),a)}return r}function Qg(n,e){let t=(function(i){Xe._getMatrix(md,Xe.workingColorSpace,i);let r=`mat3( ${md.elements.map((s=>s.toFixed(4)))} )`;switch(Xe.getTransfer(i)){case so:return[r,"LinearTransferOETF"];case Ke:return[r,"sRGBTransferOETF"];default:return console.warn("THREE.WebGLProgram: Unsupported color space: ",i),[r,"LinearTransferOETF"]}})(e);return[`vec4 ${n}( vec4 value ) {`,`	return ${t[1]}( vec4( value.rgb * ${t[0]}, value.a ) );`,"}"].join(`
`)}function e0(n,e){let t;switch(e){case 1:t="Linear";break;case 2:t="Reinhard";break;case 3:t="Cineon";break;case 4:t="ACESFilmic";break;case 6:t="AgX";break;case 7:t="Neutral";break;case 5:t="Custom";break;default:console.warn("THREE.WebGLProgram: Unsupported toneMapping:",e),t="Linear"}return"vec3 "+n+"( vec3 color ) { return "+t+"ToneMapping( color ); }"}var la=new b;function t0(){return Xe.getLuminanceCoefficients(la),["float luminance( const in vec3 rgb ) {",`	const vec3 weights = vec3( ${la.x.toFixed(4)}, ${la.y.toFixed(4)}, ${la.z.toFixed(4)} );`,"	return dot( weights, rgb );","}"].join(`
`)}function qr(n){return n!==""}function vd(n,e){let t=e.numSpotLightShadows+e.numSpotLightMaps-e.numSpotLightShadowsWithMaps;return n.replace(/NUM_DIR_LIGHTS/g,e.numDirLights).replace(/NUM_SPOT_LIGHTS/g,e.numSpotLights).replace(/NUM_SPOT_LIGHT_MAPS/g,e.numSpotLightMaps).replace(/NUM_SPOT_LIGHT_COORDS/g,t).replace(/NUM_RECT_AREA_LIGHTS/g,e.numRectAreaLights).replace(/NUM_POINT_LIGHTS/g,e.numPointLights).replace(/NUM_HEMI_LIGHTS/g,e.numHemiLights).replace(/NUM_DIR_LIGHT_SHADOWS/g,e.numDirLightShadows).replace(/NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/g,e.numSpotLightShadowsWithMaps).replace(/NUM_SPOT_LIGHT_SHADOWS/g,e.numSpotLightShadows).replace(/NUM_POINT_LIGHT_SHADOWS/g,e.numPointLightShadows)}function yd(n,e){return n.replace(/NUM_CLIPPING_PLANES/g,e.numClippingPlanes).replace(/UNION_CLIPPING_PLANES/g,e.numClippingPlanes-e.numClipIntersection)}var n0=/^[ \t]*#include +<([\w\d./]+)>/gm;function hc(n){return n.replace(n0,r0)}var i0=new Map;function r0(n,e){let t=De[e];if(t===void 0){let i=i0.get(e);if(i===void 0)throw new Error("Can not resolve #include <"+e+">");t=De[i],console.warn('THREE.WebGLRenderer: Shader chunk "%s" has been deprecated. Use "%s" instead.',e,i)}return hc(t)}var s0=/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;function xd(n){return n.replace(s0,a0)}function a0(n,e,t,i){let r="";for(let s=parseInt(e);s<parseInt(t);s++)r+=i.replace(/\[\s*i\s*\]/g,"[ "+s+" ]").replace(/UNROLLED_LOOP_INDEX/g,s);return r}function _d(n){let e=`precision ${n.precision} float;
	precision ${n.precision} int;
	precision ${n.precision} sampler2D;
	precision ${n.precision} samplerCube;
	precision ${n.precision} sampler3D;
	precision ${n.precision} sampler2DArray;
	precision ${n.precision} sampler2DShadow;
	precision ${n.precision} samplerCubeShadow;
	precision ${n.precision} sampler2DArrayShadow;
	precision ${n.precision} isampler2D;
	precision ${n.precision} isampler3D;
	precision ${n.precision} isamplerCube;
	precision ${n.precision} isampler2DArray;
	precision ${n.precision} usampler2D;
	precision ${n.precision} usampler3D;
	precision ${n.precision} usamplerCube;
	precision ${n.precision} usampler2DArray;
	`;return n.precision==="highp"?e+=`
#define HIGH_PRECISION`:n.precision==="mediump"?e+=`
#define MEDIUM_PRECISION`:n.precision==="lowp"&&(e+=`
#define LOW_PRECISION`),e}function o0(n,e,t,i){let r=n.getContext(),s=t.defines,a=t.vertexShader,o=t.fragmentShader,l=(function(O){let z="SHADOWMAP_TYPE_BASIC";return O.shadowMapType===1?z="SHADOWMAP_TYPE_PCF":O.shadowMapType===2?z="SHADOWMAP_TYPE_PCF_SOFT":O.shadowMapType===3&&(z="SHADOWMAP_TYPE_VSM"),z})(t),c=(function(O){let z="ENVMAP_TYPE_CUBE";if(O.envMap)switch(O.envMapMode){case gr:case vr:z="ENVMAP_TYPE_CUBE";break;case ro:z="ENVMAP_TYPE_CUBE_UV"}return z})(t),h=(function(O){let z="ENVMAP_MODE_REFLECTION";return O.envMap&&O.envMapMode===vr&&(z="ENVMAP_MODE_REFRACTION"),z})(t),d=(function(O){let z="ENVMAP_BLENDING_NONE";if(O.envMap)switch(O.combine){case 0:z="ENVMAP_BLENDING_MULTIPLY";break;case 1:z="ENVMAP_BLENDING_MIX";break;case 2:z="ENVMAP_BLENDING_ADD"}return z})(t),u=(function(O){let z=O.envMapCubeUVHeight;if(z===null)return null;let X=Math.log2(z)-2,V=1/z;return{texelWidth:1/(3*Math.max(Math.pow(2,X),112)),texelHeight:V,maxMip:X}})(t),p=(function(O){return[O.extensionClipCullDistance?"#extension GL_ANGLE_clip_cull_distance : require":"",O.extensionMultiDraw?"#extension GL_ANGLE_multi_draw : require":""].filter(qr).join(`
`)})(t),m=(function(O){let z=[];for(let X in O){let V=O[X];V!==!1&&z.push("#define "+X+" "+V)}return z.join(`
`)})(s),g=r.createProgram(),f,v,y=t.glslVersion?"#version "+t.glslVersion+`
`:"";t.isRawShaderMaterial?(f=["#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m].filter(qr).join(`
`),f.length>0&&(f+=`
`),v=["#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m].filter(qr).join(`
`),v.length>0&&(v+=`
`)):(f=[_d(t),"#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m,t.extensionClipCullDistance?"#define USE_CLIP_DISTANCE":"",t.batching?"#define USE_BATCHING":"",t.batchingColor?"#define USE_BATCHING_COLOR":"",t.instancing?"#define USE_INSTANCING":"",t.instancingColor?"#define USE_INSTANCING_COLOR":"",t.instancingMorph?"#define USE_INSTANCING_MORPH":"",t.useFog&&t.fog?"#define USE_FOG":"",t.useFog&&t.fogExp2?"#define FOG_EXP2":"",t.map?"#define USE_MAP":"",t.envMap?"#define USE_ENVMAP":"",t.envMap?"#define "+h:"",t.lightMap?"#define USE_LIGHTMAP":"",t.aoMap?"#define USE_AOMAP":"",t.bumpMap?"#define USE_BUMPMAP":"",t.normalMap?"#define USE_NORMALMAP":"",t.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",t.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",t.displacementMap?"#define USE_DISPLACEMENTMAP":"",t.emissiveMap?"#define USE_EMISSIVEMAP":"",t.anisotropy?"#define USE_ANISOTROPY":"",t.anisotropyMap?"#define USE_ANISOTROPYMAP":"",t.clearcoatMap?"#define USE_CLEARCOATMAP":"",t.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",t.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",t.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",t.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",t.specularMap?"#define USE_SPECULARMAP":"",t.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",t.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",t.roughnessMap?"#define USE_ROUGHNESSMAP":"",t.metalnessMap?"#define USE_METALNESSMAP":"",t.alphaMap?"#define USE_ALPHAMAP":"",t.alphaHash?"#define USE_ALPHAHASH":"",t.transmission?"#define USE_TRANSMISSION":"",t.transmissionMap?"#define USE_TRANSMISSIONMAP":"",t.thicknessMap?"#define USE_THICKNESSMAP":"",t.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",t.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",t.mapUv?"#define MAP_UV "+t.mapUv:"",t.alphaMapUv?"#define ALPHAMAP_UV "+t.alphaMapUv:"",t.lightMapUv?"#define LIGHTMAP_UV "+t.lightMapUv:"",t.aoMapUv?"#define AOMAP_UV "+t.aoMapUv:"",t.emissiveMapUv?"#define EMISSIVEMAP_UV "+t.emissiveMapUv:"",t.bumpMapUv?"#define BUMPMAP_UV "+t.bumpMapUv:"",t.normalMapUv?"#define NORMALMAP_UV "+t.normalMapUv:"",t.displacementMapUv?"#define DISPLACEMENTMAP_UV "+t.displacementMapUv:"",t.metalnessMapUv?"#define METALNESSMAP_UV "+t.metalnessMapUv:"",t.roughnessMapUv?"#define ROUGHNESSMAP_UV "+t.roughnessMapUv:"",t.anisotropyMapUv?"#define ANISOTROPYMAP_UV "+t.anisotropyMapUv:"",t.clearcoatMapUv?"#define CLEARCOATMAP_UV "+t.clearcoatMapUv:"",t.clearcoatNormalMapUv?"#define CLEARCOAT_NORMALMAP_UV "+t.clearcoatNormalMapUv:"",t.clearcoatRoughnessMapUv?"#define CLEARCOAT_ROUGHNESSMAP_UV "+t.clearcoatRoughnessMapUv:"",t.iridescenceMapUv?"#define IRIDESCENCEMAP_UV "+t.iridescenceMapUv:"",t.iridescenceThicknessMapUv?"#define IRIDESCENCE_THICKNESSMAP_UV "+t.iridescenceThicknessMapUv:"",t.sheenColorMapUv?"#define SHEEN_COLORMAP_UV "+t.sheenColorMapUv:"",t.sheenRoughnessMapUv?"#define SHEEN_ROUGHNESSMAP_UV "+t.sheenRoughnessMapUv:"",t.specularMapUv?"#define SPECULARMAP_UV "+t.specularMapUv:"",t.specularColorMapUv?"#define SPECULAR_COLORMAP_UV "+t.specularColorMapUv:"",t.specularIntensityMapUv?"#define SPECULAR_INTENSITYMAP_UV "+t.specularIntensityMapUv:"",t.transmissionMapUv?"#define TRANSMISSIONMAP_UV "+t.transmissionMapUv:"",t.thicknessMapUv?"#define THICKNESSMAP_UV "+t.thicknessMapUv:"",t.vertexTangents&&t.flatShading===!1?"#define USE_TANGENT":"",t.vertexColors?"#define USE_COLOR":"",t.vertexAlphas?"#define USE_COLOR_ALPHA":"",t.vertexUv1s?"#define USE_UV1":"",t.vertexUv2s?"#define USE_UV2":"",t.vertexUv3s?"#define USE_UV3":"",t.pointsUvs?"#define USE_POINTS_UV":"",t.flatShading?"#define FLAT_SHADED":"",t.skinning?"#define USE_SKINNING":"",t.morphTargets?"#define USE_MORPHTARGETS":"",t.morphNormals&&t.flatShading===!1?"#define USE_MORPHNORMALS":"",t.morphColors?"#define USE_MORPHCOLORS":"",t.morphTargetsCount>0?"#define MORPHTARGETS_TEXTURE_STRIDE "+t.morphTextureStride:"",t.morphTargetsCount>0?"#define MORPHTARGETS_COUNT "+t.morphTargetsCount:"",t.doubleSided?"#define DOUBLE_SIDED":"",t.flipSided?"#define FLIP_SIDED":"",t.shadowMapEnabled?"#define USE_SHADOWMAP":"",t.shadowMapEnabled?"#define "+l:"",t.sizeAttenuation?"#define USE_SIZEATTENUATION":"",t.numLightProbes>0?"#define USE_LIGHT_PROBES":"",t.logarithmicDepthBuffer?"#define USE_LOGDEPTHBUF":"",t.reverseDepthBuffer?"#define USE_REVERSEDEPTHBUF":"","uniform mat4 modelMatrix;","uniform mat4 modelViewMatrix;","uniform mat4 projectionMatrix;","uniform mat4 viewMatrix;","uniform mat3 normalMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;","#ifdef USE_INSTANCING","	attribute mat4 instanceMatrix;","#endif","#ifdef USE_INSTANCING_COLOR","	attribute vec3 instanceColor;","#endif","#ifdef USE_INSTANCING_MORPH","	uniform sampler2D morphTexture;","#endif","attribute vec3 position;","attribute vec3 normal;","attribute vec2 uv;","#ifdef USE_UV1","	attribute vec2 uv1;","#endif","#ifdef USE_UV2","	attribute vec2 uv2;","#endif","#ifdef USE_UV3","	attribute vec2 uv3;","#endif","#ifdef USE_TANGENT","	attribute vec4 tangent;","#endif","#if defined( USE_COLOR_ALPHA )","	attribute vec4 color;","#elif defined( USE_COLOR )","	attribute vec3 color;","#endif","#ifdef USE_SKINNING","	attribute vec4 skinIndex;","	attribute vec4 skinWeight;","#endif",`
`].filter(qr).join(`
`),v=[_d(t),"#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m,t.useFog&&t.fog?"#define USE_FOG":"",t.useFog&&t.fogExp2?"#define FOG_EXP2":"",t.alphaToCoverage?"#define ALPHA_TO_COVERAGE":"",t.map?"#define USE_MAP":"",t.matcap?"#define USE_MATCAP":"",t.envMap?"#define USE_ENVMAP":"",t.envMap?"#define "+c:"",t.envMap?"#define "+h:"",t.envMap?"#define "+d:"",u?"#define CUBEUV_TEXEL_WIDTH "+u.texelWidth:"",u?"#define CUBEUV_TEXEL_HEIGHT "+u.texelHeight:"",u?"#define CUBEUV_MAX_MIP "+u.maxMip+".0":"",t.lightMap?"#define USE_LIGHTMAP":"",t.aoMap?"#define USE_AOMAP":"",t.bumpMap?"#define USE_BUMPMAP":"",t.normalMap?"#define USE_NORMALMAP":"",t.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",t.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",t.emissiveMap?"#define USE_EMISSIVEMAP":"",t.anisotropy?"#define USE_ANISOTROPY":"",t.anisotropyMap?"#define USE_ANISOTROPYMAP":"",t.clearcoat?"#define USE_CLEARCOAT":"",t.clearcoatMap?"#define USE_CLEARCOATMAP":"",t.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",t.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",t.dispersion?"#define USE_DISPERSION":"",t.iridescence?"#define USE_IRIDESCENCE":"",t.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",t.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",t.specularMap?"#define USE_SPECULARMAP":"",t.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",t.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",t.roughnessMap?"#define USE_ROUGHNESSMAP":"",t.metalnessMap?"#define USE_METALNESSMAP":"",t.alphaMap?"#define USE_ALPHAMAP":"",t.alphaTest?"#define USE_ALPHATEST":"",t.alphaHash?"#define USE_ALPHAHASH":"",t.sheen?"#define USE_SHEEN":"",t.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",t.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",t.transmission?"#define USE_TRANSMISSION":"",t.transmissionMap?"#define USE_TRANSMISSIONMAP":"",t.thicknessMap?"#define USE_THICKNESSMAP":"",t.vertexTangents&&t.flatShading===!1?"#define USE_TANGENT":"",t.vertexColors||t.instancingColor||t.batchingColor?"#define USE_COLOR":"",t.vertexAlphas?"#define USE_COLOR_ALPHA":"",t.vertexUv1s?"#define USE_UV1":"",t.vertexUv2s?"#define USE_UV2":"",t.vertexUv3s?"#define USE_UV3":"",t.pointsUvs?"#define USE_POINTS_UV":"",t.gradientMap?"#define USE_GRADIENTMAP":"",t.flatShading?"#define FLAT_SHADED":"",t.doubleSided?"#define DOUBLE_SIDED":"",t.flipSided?"#define FLIP_SIDED":"",t.shadowMapEnabled?"#define USE_SHADOWMAP":"",t.shadowMapEnabled?"#define "+l:"",t.premultipliedAlpha?"#define PREMULTIPLIED_ALPHA":"",t.numLightProbes>0?"#define USE_LIGHT_PROBES":"",t.decodeVideoTexture?"#define DECODE_VIDEO_TEXTURE":"",t.decodeVideoTextureEmissive?"#define DECODE_VIDEO_TEXTURE_EMISSIVE":"",t.logarithmicDepthBuffer?"#define USE_LOGDEPTHBUF":"",t.reverseDepthBuffer?"#define USE_REVERSEDEPTHBUF":"","uniform mat4 viewMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;",t.toneMapping!==0?"#define TONE_MAPPING":"",t.toneMapping!==0?De.tonemapping_pars_fragment:"",t.toneMapping!==0?e0("toneMapping",t.toneMapping):"",t.dithering?"#define DITHERING":"",t.opaque?"#define OPAQUE":"",De.colorspace_pars_fragment,Qg("linearToOutputTexel",t.outputColorSpace),t0(),t.useDepthPacking?"#define DEPTH_PACKING "+t.depthPacking:"",`
`].filter(qr).join(`
`)),a=hc(a),a=vd(a,t),a=yd(a,t),o=hc(o),o=vd(o,t),o=yd(o,t),a=xd(a),o=xd(o),t.isRawShaderMaterial!==!0&&(y=`#version 300 es
`,f=[p,"#define attribute in","#define varying out","#define texture2D texture"].join(`
`)+`
`+f,v=["#define varying in",t.glslVersion===Du?"":"layout(location = 0) out highp vec4 pc_fragColor;",t.glslVersion===Du?"":"#define gl_FragColor pc_fragColor","#define gl_FragDepthEXT gl_FragDepth","#define texture2D texture","#define textureCube texture","#define texture2DProj textureProj","#define texture2DLodEXT textureLod","#define texture2DProjLodEXT textureProjLod","#define textureCubeLodEXT textureLod","#define texture2DGradEXT textureGrad","#define texture2DProjGradEXT textureProjGrad","#define textureCubeGradEXT textureGrad"].join(`
`)+`
`+v);let x=y+f+a,_=y+v+o,M=fd(r,r.VERTEX_SHADER,x),T=fd(r,r.FRAGMENT_SHADER,_);function C(O){if(n.debug.checkShaderErrors){let z=r.getProgramInfoLog(g).trim(),X=r.getShaderInfoLog(M).trim(),V=r.getShaderInfoLog(T).trim(),Y=!0,Z=!0;if(r.getProgramParameter(g,r.LINK_STATUS)===!1)if(Y=!1,typeof n.debug.onShaderError=="function")n.debug.onShaderError(r,g,M,T);else{let re=gd(r,M,"vertex"),ie=gd(r,T,"fragment");console.error("THREE.WebGLProgram: Shader Error "+r.getError()+" - VALIDATE_STATUS "+r.getProgramParameter(g,r.VALIDATE_STATUS)+`

Material Name: `+O.name+`
Material Type: `+O.type+`

Program Info Log: `+z+`
`+re+`
`+ie)}else z!==""?console.warn("THREE.WebGLProgram: Program Info Log:",z):X!==""&&V!==""||(Z=!1);Z&&(O.diagnostics={runnable:Y,programLog:z,vertexShader:{log:X,prefix:f},fragmentShader:{log:V,prefix:v}})}r.deleteShader(M),r.deleteShader(T),I=new mr(r,g),D=(function(z,X){let V={},Y=z.getProgramParameter(X,z.ACTIVE_ATTRIBUTES);for(let Z=0;Z<Y;Z++){let re=z.getActiveAttrib(X,Z),ie=re.name,ge=1;re.type===z.FLOAT_MAT2&&(ge=2),re.type===z.FLOAT_MAT3&&(ge=3),re.type===z.FLOAT_MAT4&&(ge=4),V[ie]={type:re.type,location:z.getAttribLocation(X,ie),locationSize:ge}}return V})(r,g)}let I,D;r.attachShader(g,M),r.attachShader(g,T),t.index0AttributeName!==void 0?r.bindAttribLocation(g,0,t.index0AttributeName):t.morphTargets===!0&&r.bindAttribLocation(g,0,"position"),r.linkProgram(g),this.getUniforms=function(){return I===void 0&&C(this),I},this.getAttributes=function(){return D===void 0&&C(this),D};let B=t.rendererExtensionParallelShaderCompile===!1;return this.isReady=function(){return B===!1&&(B=r.getProgramParameter(g,37297)),B},this.destroy=function(){i.releaseStatesOfProgram(this),r.deleteProgram(g),this.program=void 0},this.type=t.shaderType,this.name=t.shaderName,this.id=Jg++,this.cacheKey=e,this.usedTimes=1,this.program=g,this.vertexShader=M,this.fragmentShader=T,this}var l0=0,uc=class{constructor(){this.shaderCache=new Map,this.materialCache=new Map}update(e){let t=e.vertexShader,i=e.fragmentShader,r=this._getShaderStage(t),s=this._getShaderStage(i),a=this._getShaderCacheForMaterial(e);return a.has(r)===!1&&(a.add(r),r.usedTimes++),a.has(s)===!1&&(a.add(s),s.usedTimes++),this}remove(e){let t=this.materialCache.get(e);for(let i of t)i.usedTimes--,i.usedTimes===0&&this.shaderCache.delete(i.code);return this.materialCache.delete(e),this}getVertexShaderID(e){return this._getShaderStage(e.vertexShader).id}getFragmentShaderID(e){return this._getShaderStage(e.fragmentShader).id}dispose(){this.shaderCache.clear(),this.materialCache.clear()}_getShaderCacheForMaterial(e){let t=this.materialCache,i=t.get(e);return i===void 0&&(i=new Set,t.set(e,i)),i}_getShaderStage(e){let t=this.shaderCache,i=t.get(e);return i===void 0&&(i=new dc(e),t.set(e,i)),i}},dc=class{constructor(e){this.id=l0++,this.code=e,this.usedTimes=0}};function c0(n,e,t,i,r,s,a){let o=new os,l=new uc,c=new Set,h=[],d=r.logarithmicDepthBuffer,u=r.vertexTextures,p=r.precision,m={MeshDepthMaterial:"depth",MeshDistanceMaterial:"distanceRGBA",MeshNormalMaterial:"normal",MeshBasicMaterial:"basic",MeshLambertMaterial:"lambert",MeshPhongMaterial:"phong",MeshToonMaterial:"toon",MeshStandardMaterial:"physical",MeshPhysicalMaterial:"physical",MeshMatcapMaterial:"matcap",LineBasicMaterial:"basic",LineDashedMaterial:"dashed",PointsMaterial:"points",ShadowMaterial:"shadow",SpriteMaterial:"sprite"};function g(f){return c.add(f),f===0?"uv":`uv${f}`}return{getParameters:function(f,v,y,x,_){let M=x.fog,T=_.geometry,C=f.isMeshStandardMaterial?x.environment:null,I=(f.isMeshStandardMaterial?t:e).get(f.envMap||C),D=I&&I.mapping===ro?I.image.height:null,B=m[f.type];f.precision!==null&&(p=r.getMaxPrecision(f.precision),p!==f.precision&&console.warn("THREE.WebGLProgram.getParameters:",f.precision,"not supported, using",p,"instead."));let O=T.morphAttributes.position||T.morphAttributes.normal||T.morphAttributes.color,z=O!==void 0?O.length:0,X,V,Y,Z,re=0;if(T.morphAttributes.position!==void 0&&(re=1),T.morphAttributes.normal!==void 0&&(re=2),T.morphAttributes.color!==void 0&&(re=3),B){let Lr=wn[B];X=Lr.vertexShader,V=Lr.fragmentShader}else X=f.vertexShader,V=f.fragmentShader,l.update(f),Y=l.getVertexShaderID(f),Z=l.getFragmentShaderID(f);let ie=n.getRenderTarget(),ge=n.state.buffers.depth.getReversed(),_e=_.isInstancedMesh===!0,te=_.isBatchedMesh===!0,ae=!!f.map,pe=!!f.matcap,fe=!!I,ce=!!f.aoMap,A=!!f.lightMap,w=!!f.bumpMap,N=!!f.normalMap,U=!!f.displacementMap,R=!!f.emissiveMap,L=!!f.metalnessMap,S=!!f.roughnessMap,P=f.anisotropy>0,H=f.clearcoat>0,Q=f.dispersion>0,k=f.iridescence>0,K=f.sheen>0,$=f.transmission>0,ee=P&&!!f.anisotropyMap,ue=H&&!!f.clearcoatMap,he=H&&!!f.clearcoatNormalMap,ye=H&&!!f.clearcoatRoughnessMap,Ae=k&&!!f.iridescenceMap,Ve=k&&!!f.iridescenceThicknessMap,Fe=K&&!!f.sheenColorMap,xe=K&&!!f.sheenRoughnessMap,je=!!f.specularMap,Qe=!!f.specularColorMap,lt=!!f.specularIntensityMap,me=$&&!!f.transmissionMap,ke=$&&!!f.thicknessMap,Je=!!f.gradientMap,ki=!!f.alphaMap,Es=f.alphaTest>0,an=!!f.alphaHash,Tn=!!f.extensions,di=0;f.toneMapped&&(ie!==null&&ie.isXRRenderTarget!==!0||(di=n.toneMapping));let G={shaderID:B,shaderType:f.type,shaderName:f.name,vertexShader:X,fragmentShader:V,defines:f.defines,customVertexShaderID:Y,customFragmentShaderID:Z,isRawShaderMaterial:f.isRawShaderMaterial===!0,glslVersion:f.glslVersion,precision:p,batching:te,batchingColor:te&&_._colorsTexture!==null,instancing:_e,instancingColor:_e&&_.instanceColor!==null,instancingMorph:_e&&_.morphTexture!==null,supportsVertexTextures:u,outputColorSpace:ie===null?n.outputColorSpace:ie.isXRRenderTarget===!0?ie.texture.colorSpace:Ar,alphaToCoverage:!!f.alphaToCoverage,map:ae,matcap:pe,envMap:fe,envMapMode:fe&&I.mapping,envMapCubeUVHeight:D,aoMap:ce,lightMap:A,bumpMap:w,normalMap:N,displacementMap:u&&U,emissiveMap:R,normalMapObjectSpace:N&&f.normalMapType===1,normalMapTangentSpace:N&&f.normalMapType===0,metalnessMap:L,roughnessMap:S,anisotropy:P,anisotropyMap:ee,clearcoat:H,clearcoatMap:ue,clearcoatNormalMap:he,clearcoatRoughnessMap:ye,dispersion:Q,iridescence:k,iridescenceMap:Ae,iridescenceThicknessMap:Ve,sheen:K,sheenColorMap:Fe,sheenRoughnessMap:xe,specularMap:je,specularColorMap:Qe,specularIntensityMap:lt,transmission:$,transmissionMap:me,thicknessMap:ke,gradientMap:Je,opaque:f.transparent===!1&&f.blending===1&&f.alphaToCoverage===!1,alphaMap:ki,alphaTest:Es,alphaHash:an,combine:f.combine,mapUv:ae&&g(f.map.channel),aoMapUv:ce&&g(f.aoMap.channel),lightMapUv:A&&g(f.lightMap.channel),bumpMapUv:w&&g(f.bumpMap.channel),normalMapUv:N&&g(f.normalMap.channel),displacementMapUv:U&&g(f.displacementMap.channel),emissiveMapUv:R&&g(f.emissiveMap.channel),metalnessMapUv:L&&g(f.metalnessMap.channel),roughnessMapUv:S&&g(f.roughnessMap.channel),anisotropyMapUv:ee&&g(f.anisotropyMap.channel),clearcoatMapUv:ue&&g(f.clearcoatMap.channel),clearcoatNormalMapUv:he&&g(f.clearcoatNormalMap.channel),clearcoatRoughnessMapUv:ye&&g(f.clearcoatRoughnessMap.channel),iridescenceMapUv:Ae&&g(f.iridescenceMap.channel),iridescenceThicknessMapUv:Ve&&g(f.iridescenceThicknessMap.channel),sheenColorMapUv:Fe&&g(f.sheenColorMap.channel),sheenRoughnessMapUv:xe&&g(f.sheenRoughnessMap.channel),specularMapUv:je&&g(f.specularMap.channel),specularColorMapUv:Qe&&g(f.specularColorMap.channel),specularIntensityMapUv:lt&&g(f.specularIntensityMap.channel),transmissionMapUv:me&&g(f.transmissionMap.channel),thicknessMapUv:ke&&g(f.thicknessMap.channel),alphaMapUv:ki&&g(f.alphaMap.channel),vertexTangents:!!T.attributes.tangent&&(N||P),vertexColors:f.vertexColors,vertexAlphas:f.vertexColors===!0&&!!T.attributes.color&&T.attributes.color.itemSize===4,pointsUvs:_.isPoints===!0&&!!T.attributes.uv&&(ae||ki),fog:!!M,useFog:f.fog===!0,fogExp2:!!M&&M.isFogExp2,flatShading:f.flatShading===!0,sizeAttenuation:f.sizeAttenuation===!0,logarithmicDepthBuffer:d,reverseDepthBuffer:ge,skinning:_.isSkinnedMesh===!0,morphTargets:T.morphAttributes.position!==void 0,morphNormals:T.morphAttributes.normal!==void 0,morphColors:T.morphAttributes.color!==void 0,morphTargetsCount:z,morphTextureStride:re,numDirLights:v.directional.length,numPointLights:v.point.length,numSpotLights:v.spot.length,numSpotLightMaps:v.spotLightMap.length,numRectAreaLights:v.rectArea.length,numHemiLights:v.hemi.length,numDirLightShadows:v.directionalShadowMap.length,numPointLightShadows:v.pointShadowMap.length,numSpotLightShadows:v.spotShadowMap.length,numSpotLightShadowsWithMaps:v.numSpotLightShadowsWithMaps,numLightProbes:v.numLightProbes,numClippingPlanes:a.numPlanes,numClipIntersection:a.numIntersection,dithering:f.dithering,shadowMapEnabled:n.shadowMap.enabled&&y.length>0,shadowMapType:n.shadowMap.type,toneMapping:di,decodeVideoTexture:ae&&f.map.isVideoTexture===!0&&Xe.getTransfer(f.map.colorSpace)===Ke,decodeVideoTextureEmissive:R&&f.emissiveMap.isVideoTexture===!0&&Xe.getTransfer(f.emissiveMap.colorSpace)===Ke,premultipliedAlpha:f.premultipliedAlpha,doubleSided:f.side===2,flipSided:f.side===1,useDepthPacking:f.depthPacking>=0,depthPacking:f.depthPacking||0,index0AttributeName:f.index0AttributeName,extensionClipCullDistance:Tn&&f.extensions.clipCullDistance===!0&&i.has("WEBGL_clip_cull_distance"),extensionMultiDraw:(Tn&&f.extensions.multiDraw===!0||te)&&i.has("WEBGL_multi_draw"),rendererExtensionParallelShaderCompile:i.has("KHR_parallel_shader_compile"),customProgramCacheKey:f.customProgramCacheKey()};return G.vertexUv1s=c.has(1),G.vertexUv2s=c.has(2),G.vertexUv3s=c.has(3),c.clear(),G},getProgramCacheKey:function(f){let v=[];if(f.shaderID?v.push(f.shaderID):(v.push(f.customVertexShaderID),v.push(f.customFragmentShaderID)),f.defines!==void 0)for(let y in f.defines)v.push(y),v.push(f.defines[y]);return f.isRawShaderMaterial===!1&&((function(y,x){y.push(x.precision),y.push(x.outputColorSpace),y.push(x.envMapMode),y.push(x.envMapCubeUVHeight),y.push(x.mapUv),y.push(x.alphaMapUv),y.push(x.lightMapUv),y.push(x.aoMapUv),y.push(x.bumpMapUv),y.push(x.normalMapUv),y.push(x.displacementMapUv),y.push(x.emissiveMapUv),y.push(x.metalnessMapUv),y.push(x.roughnessMapUv),y.push(x.anisotropyMapUv),y.push(x.clearcoatMapUv),y.push(x.clearcoatNormalMapUv),y.push(x.clearcoatRoughnessMapUv),y.push(x.iridescenceMapUv),y.push(x.iridescenceThicknessMapUv),y.push(x.sheenColorMapUv),y.push(x.sheenRoughnessMapUv),y.push(x.specularMapUv),y.push(x.specularColorMapUv),y.push(x.specularIntensityMapUv),y.push(x.transmissionMapUv),y.push(x.thicknessMapUv),y.push(x.combine),y.push(x.fogExp2),y.push(x.sizeAttenuation),y.push(x.morphTargetsCount),y.push(x.morphAttributeCount),y.push(x.numDirLights),y.push(x.numPointLights),y.push(x.numSpotLights),y.push(x.numSpotLightMaps),y.push(x.numHemiLights),y.push(x.numRectAreaLights),y.push(x.numDirLightShadows),y.push(x.numPointLightShadows),y.push(x.numSpotLightShadows),y.push(x.numSpotLightShadowsWithMaps),y.push(x.numLightProbes),y.push(x.shadowMapType),y.push(x.toneMapping),y.push(x.numClippingPlanes),y.push(x.numClipIntersection),y.push(x.depthPacking)})(v,f),(function(y,x){o.disableAll(),x.supportsVertexTextures&&o.enable(0),x.instancing&&o.enable(1),x.instancingColor&&o.enable(2),x.instancingMorph&&o.enable(3),x.matcap&&o.enable(4),x.envMap&&o.enable(5),x.normalMapObjectSpace&&o.enable(6),x.normalMapTangentSpace&&o.enable(7),x.clearcoat&&o.enable(8),x.iridescence&&o.enable(9),x.alphaTest&&o.enable(10),x.vertexColors&&o.enable(11),x.vertexAlphas&&o.enable(12),x.vertexUv1s&&o.enable(13),x.vertexUv2s&&o.enable(14),x.vertexUv3s&&o.enable(15),x.vertexTangents&&o.enable(16),x.anisotropy&&o.enable(17),x.alphaHash&&o.enable(18),x.batching&&o.enable(19),x.dispersion&&o.enable(20),x.batchingColor&&o.enable(21),y.push(o.mask),o.disableAll(),x.fog&&o.enable(0),x.useFog&&o.enable(1),x.flatShading&&o.enable(2),x.logarithmicDepthBuffer&&o.enable(3),x.reverseDepthBuffer&&o.enable(4),x.skinning&&o.enable(5),x.morphTargets&&o.enable(6),x.morphNormals&&o.enable(7),x.morphColors&&o.enable(8),x.premultipliedAlpha&&o.enable(9),x.shadowMapEnabled&&o.enable(10),x.doubleSided&&o.enable(11),x.flipSided&&o.enable(12),x.useDepthPacking&&o.enable(13),x.dithering&&o.enable(14),x.transmission&&o.enable(15),x.sheen&&o.enable(16),x.opaque&&o.enable(17),x.pointsUvs&&o.enable(18),x.decodeVideoTexture&&o.enable(19),x.decodeVideoTextureEmissive&&o.enable(20),x.alphaToCoverage&&o.enable(21),y.push(o.mask)})(v,f),v.push(n.outputColorSpace)),v.push(f.customProgramCacheKey),v.join()},getUniforms:function(f){let v=m[f.type],y;if(v){let x=wn[v];y=$m.clone(x.uniforms)}else y=f.uniforms;return y},acquireProgram:function(f,v){let y;for(let x=0,_=h.length;x<_;x++){let M=h[x];if(M.cacheKey===v){y=M,++y.usedTimes;break}}return y===void 0&&(y=new o0(n,v,f,s),h.push(y)),y},releaseProgram:function(f){if(--f.usedTimes==0){let v=h.indexOf(f);h[v]=h[h.length-1],h.pop(),f.destroy()}},releaseShaderCache:function(f){l.remove(f)},programs:h,dispose:function(){l.dispose()}}}function h0(){let n=new WeakMap;return{has:function(e){return n.has(e)},get:function(e){let t=n.get(e);return t===void 0&&(t={},n.set(e,t)),t},remove:function(e){n.delete(e)},update:function(e,t,i){n.get(e)[t]=i},dispose:function(){n=new WeakMap}}}function u0(n,e){return n.groupOrder!==e.groupOrder?n.groupOrder-e.groupOrder:n.renderOrder!==e.renderOrder?n.renderOrder-e.renderOrder:n.material.id!==e.material.id?n.material.id-e.material.id:n.z!==e.z?n.z-e.z:n.id-e.id}function Md(n,e){return n.groupOrder!==e.groupOrder?n.groupOrder-e.groupOrder:n.renderOrder!==e.renderOrder?n.renderOrder-e.renderOrder:n.z!==e.z?e.z-n.z:n.id-e.id}function bd(){let n=[],e=0,t=[],i=[],r=[];function s(a,o,l,c,h,d){let u=n[e];return u===void 0?(u={id:a.id,object:a,geometry:o,material:l,groupOrder:c,renderOrder:a.renderOrder,z:h,group:d},n[e]=u):(u.id=a.id,u.object=a,u.geometry=o,u.material=l,u.groupOrder=c,u.renderOrder=a.renderOrder,u.z=h,u.group=d),e++,u}return{opaque:t,transmissive:i,transparent:r,init:function(){e=0,t.length=0,i.length=0,r.length=0},push:function(a,o,l,c,h,d){let u=s(a,o,l,c,h,d);l.transmission>0?i.push(u):l.transparent===!0?r.push(u):t.push(u)},unshift:function(a,o,l,c,h,d){let u=s(a,o,l,c,h,d);l.transmission>0?i.unshift(u):l.transparent===!0?r.unshift(u):t.unshift(u)},finish:function(){for(let a=e,o=n.length;a<o;a++){let l=n[a];if(l.id===null)break;l.id=null,l.object=null,l.geometry=null,l.material=null,l.group=null}},sort:function(a,o){t.length>1&&t.sort(a||u0),i.length>1&&i.sort(o||Md),r.length>1&&r.sort(o||Md)}}}function d0(){let n=new WeakMap;return{get:function(e,t){let i=n.get(e),r;return i===void 0?(r=new bd,n.set(e,[r])):t>=i.length?(r=new bd,i.push(r)):r=i[t],r},dispose:function(){n=new WeakMap}}}function p0(){let n={};return{get:function(e){if(n[e.id]!==void 0)return n[e.id];let t;switch(e.type){case"DirectionalLight":t={direction:new b,color:new Me};break;case"SpotLight":t={position:new b,direction:new b,color:new Me,distance:0,coneCos:0,penumbraCos:0,decay:0};break;case"PointLight":t={position:new b,color:new Me,distance:0,decay:0};break;case"HemisphereLight":t={direction:new b,skyColor:new Me,groundColor:new Me};break;case"RectAreaLight":t={color:new Me,position:new b,halfWidth:new b,halfHeight:new b}}return n[e.id]=t,t}}}var f0=0;function m0(n,e){return(e.castShadow?2:0)-(n.castShadow?2:0)+(e.map?1:0)-(n.map?1:0)}function g0(n){let e=new p0,t=(function(){let o={};return{get:function(l){if(o[l.id]!==void 0)return o[l.id];let c;switch(l.type){case"DirectionalLight":case"SpotLight":c={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new ne};break;case"PointLight":c={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new ne,shadowCameraNear:1,shadowCameraFar:1e3}}return o[l.id]=c,c}}})(),i={version:0,hash:{directionalLength:-1,pointLength:-1,spotLength:-1,rectAreaLength:-1,hemiLength:-1,numDirectionalShadows:-1,numPointShadows:-1,numSpotShadows:-1,numSpotMaps:-1,numLightProbes:-1},ambient:[0,0,0],probe:[],directional:[],directionalShadow:[],directionalShadowMap:[],directionalShadowMatrix:[],spot:[],spotLightMap:[],spotShadow:[],spotShadowMap:[],spotLightMatrix:[],rectArea:[],rectAreaLTC1:null,rectAreaLTC2:null,point:[],pointShadow:[],pointShadowMap:[],pointShadowMatrix:[],hemi:[],numSpotLightShadowsWithMaps:0,numLightProbes:0};for(let o=0;o<9;o++)i.probe.push(new b);let r=new b,s=new Ce,a=new Ce;return{setup:function(o){let l=0,c=0,h=0;for(let C=0;C<9;C++)i.probe[C].set(0,0,0);let d=0,u=0,p=0,m=0,g=0,f=0,v=0,y=0,x=0,_=0,M=0;o.sort(m0);for(let C=0,I=o.length;C<I;C++){let D=o[C],B=D.color,O=D.intensity,z=D.distance,X=D.shadow&&D.shadow.map?D.shadow.map.texture:null;if(D.isAmbientLight)l+=B.r*O,c+=B.g*O,h+=B.b*O;else if(D.isLightProbe){for(let V=0;V<9;V++)i.probe[V].addScaledVector(D.sh.coefficients[V],O);M++}else if(D.isDirectionalLight){let V=e.get(D);if(V.color.copy(D.color).multiplyScalar(D.intensity),D.castShadow){let Y=D.shadow,Z=t.get(D);Z.shadowIntensity=Y.intensity,Z.shadowBias=Y.bias,Z.shadowNormalBias=Y.normalBias,Z.shadowRadius=Y.radius,Z.shadowMapSize=Y.mapSize,i.directionalShadow[d]=Z,i.directionalShadowMap[d]=X,i.directionalShadowMatrix[d]=D.shadow.matrix,f++}i.directional[d]=V,d++}else if(D.isSpotLight){let V=e.get(D);V.position.setFromMatrixPosition(D.matrixWorld),V.color.copy(B).multiplyScalar(O),V.distance=z,V.coneCos=Math.cos(D.angle),V.penumbraCos=Math.cos(D.angle*(1-D.penumbra)),V.decay=D.decay,i.spot[p]=V;let Y=D.shadow;if(D.map&&(i.spotLightMap[x]=D.map,x++,Y.updateMatrices(D),D.castShadow&&_++),i.spotLightMatrix[p]=Y.matrix,D.castShadow){let Z=t.get(D);Z.shadowIntensity=Y.intensity,Z.shadowBias=Y.bias,Z.shadowNormalBias=Y.normalBias,Z.shadowRadius=Y.radius,Z.shadowMapSize=Y.mapSize,i.spotShadow[p]=Z,i.spotShadowMap[p]=X,y++}p++}else if(D.isRectAreaLight){let V=e.get(D);V.color.copy(B).multiplyScalar(O),V.halfWidth.set(.5*D.width,0,0),V.halfHeight.set(0,.5*D.height,0),i.rectArea[m]=V,m++}else if(D.isPointLight){let V=e.get(D);if(V.color.copy(D.color).multiplyScalar(D.intensity),V.distance=D.distance,V.decay=D.decay,D.castShadow){let Y=D.shadow,Z=t.get(D);Z.shadowIntensity=Y.intensity,Z.shadowBias=Y.bias,Z.shadowNormalBias=Y.normalBias,Z.shadowRadius=Y.radius,Z.shadowMapSize=Y.mapSize,Z.shadowCameraNear=Y.camera.near,Z.shadowCameraFar=Y.camera.far,i.pointShadow[u]=Z,i.pointShadowMap[u]=X,i.pointShadowMatrix[u]=D.shadow.matrix,v++}i.point[u]=V,u++}else if(D.isHemisphereLight){let V=e.get(D);V.skyColor.copy(D.color).multiplyScalar(O),V.groundColor.copy(D.groundColor).multiplyScalar(O),i.hemi[g]=V,g++}}m>0&&(n.has("OES_texture_float_linear")===!0?(i.rectAreaLTC1=le.LTC_FLOAT_1,i.rectAreaLTC2=le.LTC_FLOAT_2):(i.rectAreaLTC1=le.LTC_HALF_1,i.rectAreaLTC2=le.LTC_HALF_2)),i.ambient[0]=l,i.ambient[1]=c,i.ambient[2]=h;let T=i.hash;T.directionalLength===d&&T.pointLength===u&&T.spotLength===p&&T.rectAreaLength===m&&T.hemiLength===g&&T.numDirectionalShadows===f&&T.numPointShadows===v&&T.numSpotShadows===y&&T.numSpotMaps===x&&T.numLightProbes===M||(i.directional.length=d,i.spot.length=p,i.rectArea.length=m,i.point.length=u,i.hemi.length=g,i.directionalShadow.length=f,i.directionalShadowMap.length=f,i.pointShadow.length=v,i.pointShadowMap.length=v,i.spotShadow.length=y,i.spotShadowMap.length=y,i.directionalShadowMatrix.length=f,i.pointShadowMatrix.length=v,i.spotLightMatrix.length=y+x-_,i.spotLightMap.length=x,i.numSpotLightShadowsWithMaps=_,i.numLightProbes=M,T.directionalLength=d,T.pointLength=u,T.spotLength=p,T.rectAreaLength=m,T.hemiLength=g,T.numDirectionalShadows=f,T.numPointShadows=v,T.numSpotShadows=y,T.numSpotMaps=x,T.numLightProbes=M,i.version=f0++)},setupView:function(o,l){let c=0,h=0,d=0,u=0,p=0,m=l.matrixWorldInverse;for(let g=0,f=o.length;g<f;g++){let v=o[g];if(v.isDirectionalLight){let y=i.directional[c];y.direction.setFromMatrixPosition(v.matrixWorld),r.setFromMatrixPosition(v.target.matrixWorld),y.direction.sub(r),y.direction.transformDirection(m),c++}else if(v.isSpotLight){let y=i.spot[d];y.position.setFromMatrixPosition(v.matrixWorld),y.position.applyMatrix4(m),y.direction.setFromMatrixPosition(v.matrixWorld),r.setFromMatrixPosition(v.target.matrixWorld),y.direction.sub(r),y.direction.transformDirection(m),d++}else if(v.isRectAreaLight){let y=i.rectArea[u];y.position.setFromMatrixPosition(v.matrixWorld),y.position.applyMatrix4(m),a.identity(),s.copy(v.matrixWorld),s.premultiply(m),a.extractRotation(s),y.halfWidth.set(.5*v.width,0,0),y.halfHeight.set(0,.5*v.height,0),y.halfWidth.applyMatrix4(a),y.halfHeight.applyMatrix4(a),u++}else if(v.isPointLight){let y=i.point[h];y.position.setFromMatrixPosition(v.matrixWorld),y.position.applyMatrix4(m),h++}else if(v.isHemisphereLight){let y=i.hemi[p];y.direction.setFromMatrixPosition(v.matrixWorld),y.direction.transformDirection(m),p++}}},state:i}}function Sd(n){let e=new g0(n),t=[],i=[],r={lightsArray:t,shadowsArray:i,camera:null,lights:e,transmissionRenderTarget:{}};return{init:function(s){r.camera=s,t.length=0,i.length=0},state:r,setupLights:function(){e.setup(t)},setupLightsView:function(s){e.setupView(t,s)},pushLight:function(s){t.push(s)},pushShadow:function(s){i.push(s)}}}function v0(n){let e=new WeakMap;return{get:function(t,i=0){let r=e.get(t),s;return r===void 0?(s=new Sd(n),e.set(t,[s])):i>=r.length?(s=new Sd(n),r.push(s)):s=r[i],s},dispose:function(){e=new WeakMap}}}var pc=class extends Pn{static get type(){return"MeshDepthMaterial"}constructor(e){super(),this.isMeshDepthMaterial=!0,this.depthPacking=3200,this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.wireframe=!1,this.wireframeLinewidth=1,this.setValues(e)}copy(e){return super.copy(e),this.depthPacking=e.depthPacking,this.map=e.map,this.alphaMap=e.alphaMap,this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this}},fc=class extends Pn{static get type(){return"MeshDistanceMaterial"}constructor(e){super(),this.isMeshDistanceMaterial=!0,this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.setValues(e)}copy(e){return super.copy(e),this.map=e.map,this.alphaMap=e.alphaMap,this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this}};function y0(n,e,t){let i=new br,r=new ne,s=new ne,a=new Ye,o=new pc({depthPacking:3201}),l=new fc,c={},h=t.maxTextureSize,d={[nm]:1,[Zc]:0,[In]:2},u=new Dt({defines:{VSM_SAMPLES:8},uniforms:{shadow_pass:{value:null},resolution:{value:new ne},radius:{value:4}},vertexShader:`void main() {
	gl_Position = vec4( position, 1.0 );
}`,fragmentShader:`uniform sampler2D shadow_pass;
uniform vec2 resolution;
uniform float radius;
#include <packing>
void main() {
	const float samples = float( VSM_SAMPLES );
	float mean = 0.0;
	float squared_mean = 0.0;
	float uvStride = samples <= 1.0 ? 0.0 : 2.0 / ( samples - 1.0 );
	float uvStart = samples <= 1.0 ? 0.0 : - 1.0;
	for ( float i = 0.0; i < samples; i ++ ) {
		float uvOffset = uvStart + i * uvStride;
		#ifdef HORIZONTAL_PASS
			vec2 distribution = unpackRGBATo2Half( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( uvOffset, 0.0 ) * radius ) / resolution ) );
			mean += distribution.x;
			squared_mean += distribution.y * distribution.y + distribution.x * distribution.x;
		#else
			float depth = unpackRGBAToDepth( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( 0.0, uvOffset ) * radius ) / resolution ) );
			mean += depth;
			squared_mean += depth * depth;
		#endif
	}
	mean = mean / samples;
	squared_mean = squared_mean / samples;
	float std_dev = sqrt( squared_mean - mean * mean );
	gl_FragColor = pack2HalfToRGBA( vec2( mean, std_dev ) );
}`}),p=u.clone();p.defines.HORIZONTAL_PASS=1;let m=new We;m.setAttribute("position",new $e(new Float32Array([-1,-1,.5,3,-1,.5,-1,3,.5]),3));let g=new oe(m,u),f=this;this.enabled=!1,this.autoUpdate=!0,this.needsUpdate=!1,this.type=1;let v=this.type;function y(T,C){let I=e.update(g);u.defines.VSM_SAMPLES!==T.blurSamples&&(u.defines.VSM_SAMPLES=T.blurSamples,p.defines.VSM_SAMPLES=T.blurSamples,u.needsUpdate=!0,p.needsUpdate=!0),T.mapPass===null&&(T.mapPass=new jn(r.x,r.y)),u.uniforms.shadow_pass.value=T.map.texture,u.uniforms.resolution.value=T.mapSize,u.uniforms.radius.value=T.radius,n.setRenderTarget(T.mapPass),n.clear(),n.renderBufferDirect(C,null,I,u,g,null),p.uniforms.shadow_pass.value=T.mapPass.texture,p.uniforms.resolution.value=T.mapSize,p.uniforms.radius.value=T.radius,n.setRenderTarget(T.map),n.clear(),n.renderBufferDirect(C,null,I,p,g,null)}function x(T,C,I,D){let B=null,O=I.isPointLight===!0?T.customDistanceMaterial:T.customDepthMaterial;if(O!==void 0)B=O;else if(B=I.isPointLight===!0?l:o,n.localClippingEnabled&&C.clipShadows===!0&&Array.isArray(C.clippingPlanes)&&C.clippingPlanes.length!==0||C.displacementMap&&C.displacementScale!==0||C.alphaMap&&C.alphaTest>0||C.map&&C.alphaTest>0){let z=B.uuid,X=C.uuid,V=c[z];V===void 0&&(V={},c[z]=V);let Y=V[X];Y===void 0&&(Y=B.clone(),V[X]=Y,C.addEventListener("dispose",M)),B=Y}return B.visible=C.visible,B.wireframe=C.wireframe,B.side=D===3?C.shadowSide!==null?C.shadowSide:C.side:C.shadowSide!==null?C.shadowSide:d[C.side],B.alphaMap=C.alphaMap,B.alphaTest=C.alphaTest,B.map=C.map,B.clipShadows=C.clipShadows,B.clippingPlanes=C.clippingPlanes,B.clipIntersection=C.clipIntersection,B.displacementMap=C.displacementMap,B.displacementScale=C.displacementScale,B.displacementBias=C.displacementBias,B.wireframeLinewidth=C.wireframeLinewidth,B.linewidth=C.linewidth,I.isPointLight===!0&&B.isMeshDistanceMaterial===!0&&(n.properties.get(B).light=I),B}function _(T,C,I,D,B){if(T.visible===!1)return;if(T.layers.test(C.layers)&&(T.isMesh||T.isLine||T.isPoints)&&(T.castShadow||T.receiveShadow&&B===3)&&(!T.frustumCulled||i.intersectsObject(T))){T.modelViewMatrix.multiplyMatrices(I.matrixWorldInverse,T.matrixWorld);let z=e.update(T),X=T.material;if(Array.isArray(X)){let V=z.groups;for(let Y=0,Z=V.length;Y<Z;Y++){let re=V[Y],ie=X[re.materialIndex];if(ie&&ie.visible){let ge=x(T,ie,D,B);T.onBeforeShadow(n,T,C,I,z,ge,re),n.renderBufferDirect(I,null,z,ge,T,re),T.onAfterShadow(n,T,C,I,z,ge,re)}}}else if(X.visible){let V=x(T,X,D,B);T.onBeforeShadow(n,T,C,I,z,V,null),n.renderBufferDirect(I,null,z,V,T,null),T.onAfterShadow(n,T,C,I,z,V,null)}}let O=T.children;for(let z=0,X=O.length;z<X;z++)_(O[z],C,I,D,B)}function M(T){T.target.removeEventListener("dispose",M);for(let C in c){let I=c[C],D=T.target.uuid;D in I&&(I[D].dispose(),delete I[D])}}this.render=function(T,C,I){if(f.enabled===!1||f.autoUpdate===!1&&f.needsUpdate===!1||T.length===0)return;let D=n.getRenderTarget(),B=n.getActiveCubeFace(),O=n.getActiveMipmapLevel(),z=n.state;z.setBlending(0),z.buffers.color.setClear(1,1,1,1),z.buffers.depth.setTest(!0),z.setScissorTest(!1);let X=v!==3&&this.type===3,V=v===3&&this.type!==3;for(let Y=0,Z=T.length;Y<Z;Y++){let re=T[Y],ie=re.shadow;if(ie===void 0){console.warn("THREE.WebGLShadowMap:",re,"has no shadow.");continue}if(ie.autoUpdate===!1&&ie.needsUpdate===!1)continue;r.copy(ie.mapSize);let ge=ie.getFrameExtents();if(r.multiply(ge),s.copy(ie.mapSize),(r.x>h||r.y>h)&&(r.x>h&&(s.x=Math.floor(h/ge.x),r.x=s.x*ge.x,ie.mapSize.x=s.x),r.y>h&&(s.y=Math.floor(h/ge.y),r.y=s.y*ge.y,ie.mapSize.y=s.y)),ie.map===null||X===!0||V===!0){let te=this.type!==3?{minFilter:Kt,magFilter:Kt}:{};ie.map!==null&&ie.map.dispose(),ie.map=new jn(r.x,r.y,te),ie.map.texture.name=re.name+".shadowMap",ie.camera.updateProjectionMatrix()}n.setRenderTarget(ie.map),n.clear();let _e=ie.getViewportCount();for(let te=0;te<_e;te++){let ae=ie.getViewport(te);a.set(s.x*ae.x,s.y*ae.y,s.x*ae.z,s.y*ae.w),z.viewport(a),ie.updateMatrices(re,te),i=ie.getFrustum(),_(C,I,ie.camera,re,this.type)}ie.isPointLightShadow!==!0&&this.type===3&&y(ie,I),ie.needsUpdate=!1}v=this.type,f.needsUpdate=!1,n.setRenderTarget(D,B,O)}}var x0={[ym]:1,[_m]:6,[bm]:7,[Mm]:5,[xm]:0,[Tm]:2,[Em]:4,[Sm]:3};function _0(n,e){let t=new function(){let S=!1,P=new Ye,H=null,Q=new Ye(0,0,0,0);return{setMask:function(k){H===k||S||(n.colorMask(k,k,k,k),H=k)},setLocked:function(k){S=k},setClear:function(k,K,$,ee,ue){ue===!0&&(k*=ee,K*=ee,$*=ee),P.set(k,K,$,ee),Q.equals(P)===!1&&(n.clearColor(k,K,$,ee),Q.copy(P))},reset:function(){S=!1,H=null,Q.set(-1,0,0,0)}}},i=new function(){let S=!1,P=!1,H=null,Q=null,k=null;return{setReversed:function(K){if(P!==K){let $=e.get("EXT_clip_control");P?$.clipControlEXT($.LOWER_LEFT_EXT,$.ZERO_TO_ONE_EXT):$.clipControlEXT($.LOWER_LEFT_EXT,$.NEGATIVE_ONE_TO_ONE_EXT);let ee=k;k=null,this.setClear(ee)}P=K},getReversed:function(){return P},setTest:function(K){K?fe(n.DEPTH_TEST):ce(n.DEPTH_TEST)},setMask:function(K){H===K||S||(n.depthMask(K),H=K)},setFunc:function(K){if(P&&(K=x0[K]),Q!==K){switch(K){case 0:n.depthFunc(n.NEVER);break;case 1:n.depthFunc(n.ALWAYS);break;case 2:n.depthFunc(n.LESS);break;case 3:default:n.depthFunc(n.LEQUAL);break;case 4:n.depthFunc(n.EQUAL);break;case 5:n.depthFunc(n.GEQUAL);break;case 6:n.depthFunc(n.GREATER);break;case 7:n.depthFunc(n.NOTEQUAL)}Q=K}},setLocked:function(K){S=K},setClear:function(K){k!==K&&(P&&(K=1-K),n.clearDepth(K),k=K)},reset:function(){S=!1,H=null,Q=null,k=null,P=!1}}},r=new function(){let S=!1,P=null,H=null,Q=null,k=null,K=null,$=null,ee=null,ue=null;return{setTest:function(he){S||(he?fe(n.STENCIL_TEST):ce(n.STENCIL_TEST))},setMask:function(he){P===he||S||(n.stencilMask(he),P=he)},setFunc:function(he,ye,Ae){H===he&&Q===ye&&k===Ae||(n.stencilFunc(he,ye,Ae),H=he,Q=ye,k=Ae)},setOp:function(he,ye,Ae){K===he&&$===ye&&ee===Ae||(n.stencilOp(he,ye,Ae),K=he,$=ye,ee=Ae)},setLocked:function(he){S=he},setClear:function(he){ue!==he&&(n.clearStencil(he),ue=he)},reset:function(){S=!1,P=null,H=null,Q=null,k=null,K=null,$=null,ee=null,ue=null}}},s=new WeakMap,a=new WeakMap,o={},l={},c=new WeakMap,h=[],d=null,u=!1,p=null,m=null,g=null,f=null,v=null,y=null,x=null,_=new Me(0,0,0),M=0,T=!1,C=null,I=null,D=null,B=null,O=null,z=n.getParameter(n.MAX_COMBINED_TEXTURE_IMAGE_UNITS),X=!1,V=0,Y=n.getParameter(n.VERSION);Y.indexOf("WebGL")!==-1?(V=parseFloat(/^WebGL (\d)/.exec(Y)[1]),X=V>=1):Y.indexOf("OpenGL ES")!==-1&&(V=parseFloat(/^OpenGL ES (\d)/.exec(Y)[1]),X=V>=2);let Z=null,re={},ie=n.getParameter(n.SCISSOR_BOX),ge=n.getParameter(n.VIEWPORT),_e=new Ye().fromArray(ie),te=new Ye().fromArray(ge);function ae(S,P,H,Q){let k=new Uint8Array(4),K=n.createTexture();n.bindTexture(S,K),n.texParameteri(S,n.TEXTURE_MIN_FILTER,n.NEAREST),n.texParameteri(S,n.TEXTURE_MAG_FILTER,n.NEAREST);for(let $=0;$<H;$++)S===n.TEXTURE_3D||S===n.TEXTURE_2D_ARRAY?n.texImage3D(P,0,n.RGBA,1,1,Q,0,n.RGBA,n.UNSIGNED_BYTE,k):n.texImage2D(P+$,0,n.RGBA,1,1,0,n.RGBA,n.UNSIGNED_BYTE,k);return K}let pe={};function fe(S){o[S]!==!0&&(n.enable(S),o[S]=!0)}function ce(S){o[S]!==!1&&(n.disable(S),o[S]=!1)}pe[n.TEXTURE_2D]=ae(n.TEXTURE_2D,n.TEXTURE_2D,1),pe[n.TEXTURE_CUBE_MAP]=ae(n.TEXTURE_CUBE_MAP,n.TEXTURE_CUBE_MAP_POSITIVE_X,6),pe[n.TEXTURE_2D_ARRAY]=ae(n.TEXTURE_2D_ARRAY,n.TEXTURE_2D_ARRAY,1,1),pe[n.TEXTURE_3D]=ae(n.TEXTURE_3D,n.TEXTURE_3D,1,1),t.setClear(0,0,0,1),i.setClear(1),r.setClear(0),fe(n.DEPTH_TEST),i.setFunc(3),U(!1),R(1),fe(n.CULL_FACE),N(0);let A={[Ai]:n.FUNC_ADD,[im]:n.FUNC_SUBTRACT,[rm]:n.FUNC_REVERSE_SUBTRACT};A[103]=n.MIN,A[104]=n.MAX;let w={[sm]:n.ZERO,[am]:n.ONE,[om]:n.SRC_COLOR,[bl]:n.SRC_ALPHA,[pm]:n.SRC_ALPHA_SATURATE,[um]:n.DST_COLOR,[cm]:n.DST_ALPHA,[lm]:n.ONE_MINUS_SRC_COLOR,[Sl]:n.ONE_MINUS_SRC_ALPHA,[dm]:n.ONE_MINUS_DST_COLOR,[hm]:n.ONE_MINUS_DST_ALPHA,[fm]:n.CONSTANT_COLOR,[mm]:n.ONE_MINUS_CONSTANT_COLOR,[gm]:n.CONSTANT_ALPHA,[vm]:n.ONE_MINUS_CONSTANT_ALPHA};function N(S,P,H,Q,k,K,$,ee,ue,he){if(S!==0){if(u===!1&&(fe(n.BLEND),u=!0),S===5)k=k||P,K=K||H,$=$||Q,P===m&&k===v||(n.blendEquationSeparate(A[P],A[k]),m=P,v=k),H===g&&Q===f&&K===y&&$===x||(n.blendFuncSeparate(w[H],w[Q],w[K],w[$]),g=H,f=Q,y=K,x=$),ee.equals(_)!==!1&&ue===M||(n.blendColor(ee.r,ee.g,ee.b,ue),_.copy(ee),M=ue),p=S,T=!1;else if(S!==p||he!==T){if(m===Ai&&v===Ai||(n.blendEquation(n.FUNC_ADD),m=Ai,v=Ai),he)switch(S){case 1:n.blendFuncSeparate(n.ONE,n.ONE_MINUS_SRC_ALPHA,n.ONE,n.ONE_MINUS_SRC_ALPHA);break;case 2:n.blendFunc(n.ONE,n.ONE);break;case 3:n.blendFuncSeparate(n.ZERO,n.ONE_MINUS_SRC_COLOR,n.ZERO,n.ONE);break;case 4:n.blendFuncSeparate(n.ZERO,n.SRC_COLOR,n.ZERO,n.SRC_ALPHA);break;default:console.error("THREE.WebGLState: Invalid blending: ",S)}else switch(S){case 1:n.blendFuncSeparate(n.SRC_ALPHA,n.ONE_MINUS_SRC_ALPHA,n.ONE,n.ONE_MINUS_SRC_ALPHA);break;case 2:n.blendFunc(n.SRC_ALPHA,n.ONE);break;case 3:n.blendFuncSeparate(n.ZERO,n.ONE_MINUS_SRC_COLOR,n.ZERO,n.ONE);break;case 4:n.blendFunc(n.ZERO,n.SRC_COLOR);break;default:console.error("THREE.WebGLState: Invalid blending: ",S)}g=null,f=null,y=null,x=null,_.set(0,0,0),M=0,p=S,T=he}}else u===!0&&(ce(n.BLEND),u=!1)}function U(S){C!==S&&(S?n.frontFace(n.CW):n.frontFace(n.CCW),C=S)}function R(S){S!==0?(fe(n.CULL_FACE),S!==I&&(S===1?n.cullFace(n.BACK):S===2?n.cullFace(n.FRONT):n.cullFace(n.FRONT_AND_BACK))):ce(n.CULL_FACE),I=S}function L(S,P,H){S?(fe(n.POLYGON_OFFSET_FILL),B===P&&O===H||(n.polygonOffset(P,H),B=P,O=H)):ce(n.POLYGON_OFFSET_FILL)}return{buffers:{color:t,depth:i,stencil:r},enable:fe,disable:ce,bindFramebuffer:function(S,P){return l[S]!==P&&(n.bindFramebuffer(S,P),l[S]=P,S===n.DRAW_FRAMEBUFFER&&(l[n.FRAMEBUFFER]=P),S===n.FRAMEBUFFER&&(l[n.DRAW_FRAMEBUFFER]=P),!0)},drawBuffers:function(S,P){let H=h,Q=!1;if(S){H=c.get(P),H===void 0&&(H=[],c.set(P,H));let k=S.textures;if(H.length!==k.length||H[0]!==n.COLOR_ATTACHMENT0){for(let K=0,$=k.length;K<$;K++)H[K]=n.COLOR_ATTACHMENT0+K;H.length=k.length,Q=!0}}else H[0]!==n.BACK&&(H[0]=n.BACK,Q=!0);Q&&n.drawBuffers(H)},useProgram:function(S){return d!==S&&(n.useProgram(S),d=S,!0)},setBlending:N,setMaterial:function(S,P){S.side===2?ce(n.CULL_FACE):fe(n.CULL_FACE);let H=S.side===1;P&&(H=!H),U(H),S.blending===1&&S.transparent===!1?N(0):N(S.blending,S.blendEquation,S.blendSrc,S.blendDst,S.blendEquationAlpha,S.blendSrcAlpha,S.blendDstAlpha,S.blendColor,S.blendAlpha,S.premultipliedAlpha),i.setFunc(S.depthFunc),i.setTest(S.depthTest),i.setMask(S.depthWrite),t.setMask(S.colorWrite);let Q=S.stencilWrite;r.setTest(Q),Q&&(r.setMask(S.stencilWriteMask),r.setFunc(S.stencilFunc,S.stencilRef,S.stencilFuncMask),r.setOp(S.stencilFail,S.stencilZFail,S.stencilZPass)),L(S.polygonOffset,S.polygonOffsetFactor,S.polygonOffsetUnits),S.alphaToCoverage===!0?fe(n.SAMPLE_ALPHA_TO_COVERAGE):ce(n.SAMPLE_ALPHA_TO_COVERAGE)},setFlipSided:U,setCullFace:R,setLineWidth:function(S){S!==D&&(X&&n.lineWidth(S),D=S)},setPolygonOffset:L,setScissorTest:function(S){S?fe(n.SCISSOR_TEST):ce(n.SCISSOR_TEST)},activeTexture:function(S){S===void 0&&(S=n.TEXTURE0+z-1),Z!==S&&(n.activeTexture(S),Z=S)},bindTexture:function(S,P,H){H===void 0&&(H=Z===null?n.TEXTURE0+z-1:Z);let Q=re[H];Q===void 0&&(Q={type:void 0,texture:void 0},re[H]=Q),Q.type===S&&Q.texture===P||(Z!==H&&(n.activeTexture(H),Z=H),n.bindTexture(S,P||pe[S]),Q.type=S,Q.texture=P)},unbindTexture:function(){let S=re[Z];S!==void 0&&S.type!==void 0&&(n.bindTexture(S.type,null),S.type=void 0,S.texture=void 0)},compressedTexImage2D:function(){try{n.compressedTexImage2D.apply(n,arguments)}catch(S){console.error("THREE.WebGLState:",S)}},compressedTexImage3D:function(){try{n.compressedTexImage3D.apply(n,arguments)}catch(S){console.error("THREE.WebGLState:",S)}},texImage2D:function(){try{n.texImage2D.apply(n,arguments)}catch(S){console.error("THREE.WebGLState:",S)}},texImage3D:function(){try{n.texImage3D.apply(n,arguments)}catch(S){console.error("THREE.WebGLState:",S)}},updateUBOMapping:function(S,P){let H=a.get(P);H===void 0&&(H=new WeakMap,a.set(P,H));let Q=H.get(S);Q===void 0&&(Q=n.getUniformBlockIndex(P,S.name),H.set(S,Q))},uniformBlockBinding:function(S,P){let H=a.get(P).get(S);s.get(P)!==H&&(n.uniformBlockBinding(P,H,S.__bindingPointIndex),s.set(P,H))},texStorage2D:function(){try{n.texStorage2D.apply(n,arguments)}catch(S){console.error("THREE.WebGLState:",S)}},texStorage3D:function(){try{n.texStorage3D.apply(n,arguments)}catch(S){console.error("THREE.WebGLState:",S)}},texSubImage2D:function(){try{n.texSubImage2D.apply(n,arguments)}catch(S){console.error("THREE.WebGLState:",S)}},texSubImage3D:function(){try{n.texSubImage3D.apply(n,arguments)}catch(S){console.error("THREE.WebGLState:",S)}},compressedTexSubImage2D:function(){try{n.compressedTexSubImage2D.apply(n,arguments)}catch(S){console.error("THREE.WebGLState:",S)}},compressedTexSubImage3D:function(){try{n.compressedTexSubImage3D.apply(n,arguments)}catch(S){console.error("THREE.WebGLState:",S)}},scissor:function(S){_e.equals(S)===!1&&(n.scissor(S.x,S.y,S.z,S.w),_e.copy(S))},viewport:function(S){te.equals(S)===!1&&(n.viewport(S.x,S.y,S.z,S.w),te.copy(S))},reset:function(){n.disable(n.BLEND),n.disable(n.CULL_FACE),n.disable(n.DEPTH_TEST),n.disable(n.POLYGON_OFFSET_FILL),n.disable(n.SCISSOR_TEST),n.disable(n.STENCIL_TEST),n.disable(n.SAMPLE_ALPHA_TO_COVERAGE),n.blendEquation(n.FUNC_ADD),n.blendFunc(n.ONE,n.ZERO),n.blendFuncSeparate(n.ONE,n.ZERO,n.ONE,n.ZERO),n.blendColor(0,0,0,0),n.colorMask(!0,!0,!0,!0),n.clearColor(0,0,0,0),n.depthMask(!0),n.depthFunc(n.LESS),i.setReversed(!1),n.clearDepth(1),n.stencilMask(4294967295),n.stencilFunc(n.ALWAYS,0,4294967295),n.stencilOp(n.KEEP,n.KEEP,n.KEEP),n.clearStencil(0),n.cullFace(n.BACK),n.frontFace(n.CCW),n.polygonOffset(0,0),n.activeTexture(n.TEXTURE0),n.bindFramebuffer(n.FRAMEBUFFER,null),n.bindFramebuffer(n.DRAW_FRAMEBUFFER,null),n.bindFramebuffer(n.READ_FRAMEBUFFER,null),n.useProgram(null),n.lineWidth(1),n.scissor(0,0,n.canvas.width,n.canvas.height),n.viewport(0,0,n.canvas.width,n.canvas.height),o={},Z=null,re={},l={},c=new WeakMap,h=[],d=null,u=!1,p=null,m=null,g=null,f=null,v=null,y=null,x=null,_=new Me(0,0,0),M=0,T=!1,C=null,I=null,D=null,B=null,O=null,_e.set(0,0,n.canvas.width,n.canvas.height),te.set(0,0,n.canvas.width,n.canvas.height),t.reset(),i.reset(),r.reset()}}}function Td(n,e,t,i){let r=(function(s){switch(s){case li:case jd:return{byteLength:1,components:1};case ss:case qd:case _s:return{byteLength:2,components:1};case Qc:case eh:return{byteLength:2,components:4};case Pi:case Jc:case Rn:return{byteLength:4,components:1};case Yd:return{byteLength:4,components:3}}throw new Error(`Unknown texture type ${s}.`)})(i);switch(t){case $d:case Zd:return n*e;case Jd:return n*e*2;case th:case nh:return n*e/r.components*r.byteLength;case Qd:case ih:return n*e*2/r.components*r.byteLength;case Kd:return n*e*3/r.components*r.byteLength;case Cn:case rh:return n*e*4/r.components*r.byteLength;case ba:case Sa:return Math.floor((n+3)/4)*Math.floor((e+3)/4)*8;case Ta:case Ea:return Math.floor((n+3)/4)*Math.floor((e+3)/4)*16;case Rl:case Pl:return Math.max(n,16)*Math.max(e,8)/4;case Al:case Cl:return Math.max(n,8)*Math.max(e,8)/2;case Il:case Ll:return Math.floor((n+3)/4)*Math.floor((e+3)/4)*8;case Ul:case Dl:return Math.floor((n+3)/4)*Math.floor((e+3)/4)*16;case Nl:return Math.floor((n+4)/5)*Math.floor((e+3)/4)*16;case Ol:return Math.floor((n+4)/5)*Math.floor((e+4)/5)*16;case zl:return Math.floor((n+5)/6)*Math.floor((e+4)/5)*16;case Fl:return Math.floor((n+5)/6)*Math.floor((e+5)/6)*16;case Bl:return Math.floor((n+7)/8)*Math.floor((e+4)/5)*16;case kl:return Math.floor((n+7)/8)*Math.floor((e+5)/6)*16;case Hl:return Math.floor((n+7)/8)*Math.floor((e+7)/8)*16;case Gl:return Math.floor((n+9)/10)*Math.floor((e+4)/5)*16;case Vl:return Math.floor((n+9)/10)*Math.floor((e+5)/6)*16;case Wl:return Math.floor((n+9)/10)*Math.floor((e+7)/8)*16;case Xl:return Math.floor((n+9)/10)*Math.floor((e+9)/10)*16;case jl:return Math.floor((n+11)/12)*Math.floor((e+9)/10)*16;case ql:return Math.floor((n+11)/12)*Math.floor((e+11)/12)*16;case wa:case Yl:case $l:return Math.ceil(n/4)*Math.ceil(e/4)*16;case ep:case Kl:return Math.ceil(n/4)*Math.ceil(e/4)*8;case Zl:case Jl:return Math.ceil(n/4)*Math.ceil(e/4)*16}throw new Error(`Unable to determine texture byte length for ${t} format.`)}function M0(n,e,t,i,r,s,a){let o=e.has("WEBGL_multisampled_render_to_texture")?e.get("WEBGL_multisampled_render_to_texture"):null,l=typeof navigator<"u"&&/OculusBrowser/g.test(navigator.userAgent),c=new ne,h=new WeakMap,d,u=new WeakMap,p=!1;try{p=typeof OffscreenCanvas<"u"&&new OffscreenCanvas(1,1).getContext("2d")!==null}catch{}function m(A,w){return p?new OffscreenCanvas(A,w):Pa("canvas")}function g(A,w,N){let U=1,R=ce(A);if((R.width>N||R.height>N)&&(U=N/Math.max(R.width,R.height)),U<1){if(typeof HTMLImageElement<"u"&&A instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&A instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&A instanceof ImageBitmap||typeof VideoFrame<"u"&&A instanceof VideoFrame){let L=Math.floor(U*R.width),S=Math.floor(U*R.height);d===void 0&&(d=m(L,S));let P=w?m(L,S):d;return P.width=L,P.height=S,P.getContext("2d").drawImage(A,0,0,L,S),console.warn("THREE.WebGLRenderer: Texture has been resized from ("+R.width+"x"+R.height+") to ("+L+"x"+S+")."),P}return"data"in A&&console.warn("THREE.WebGLRenderer: Image in DataTexture is too big ("+R.width+"x"+R.height+")."),A}return A}function f(A){return A.generateMipmaps}function v(A){n.generateMipmap(A)}function y(A){return A.isWebGLCubeRenderTarget?n.TEXTURE_CUBE_MAP:A.isWebGL3DRenderTarget?n.TEXTURE_3D:A.isWebGLArrayRenderTarget||A.isCompressedArrayTexture?n.TEXTURE_2D_ARRAY:n.TEXTURE_2D}function x(A,w,N,U,R=!1){if(A!==null){if(n[A]!==void 0)return n[A];console.warn("THREE.WebGLRenderer: Attempt to use non-existing WebGL internal format '"+A+"'")}let L=w;if(w===n.RED&&(N===n.FLOAT&&(L=n.R32F),N===n.HALF_FLOAT&&(L=n.R16F),N===n.UNSIGNED_BYTE&&(L=n.R8)),w===n.RED_INTEGER&&(N===n.UNSIGNED_BYTE&&(L=n.R8UI),N===n.UNSIGNED_SHORT&&(L=n.R16UI),N===n.UNSIGNED_INT&&(L=n.R32UI),N===n.BYTE&&(L=n.R8I),N===n.SHORT&&(L=n.R16I),N===n.INT&&(L=n.R32I)),w===n.RG&&(N===n.FLOAT&&(L=n.RG32F),N===n.HALF_FLOAT&&(L=n.RG16F),N===n.UNSIGNED_BYTE&&(L=n.RG8)),w===n.RG_INTEGER&&(N===n.UNSIGNED_BYTE&&(L=n.RG8UI),N===n.UNSIGNED_SHORT&&(L=n.RG16UI),N===n.UNSIGNED_INT&&(L=n.RG32UI),N===n.BYTE&&(L=n.RG8I),N===n.SHORT&&(L=n.RG16I),N===n.INT&&(L=n.RG32I)),w===n.RGB_INTEGER&&(N===n.UNSIGNED_BYTE&&(L=n.RGB8UI),N===n.UNSIGNED_SHORT&&(L=n.RGB16UI),N===n.UNSIGNED_INT&&(L=n.RGB32UI),N===n.BYTE&&(L=n.RGB8I),N===n.SHORT&&(L=n.RGB16I),N===n.INT&&(L=n.RGB32I)),w===n.RGBA_INTEGER&&(N===n.UNSIGNED_BYTE&&(L=n.RGBA8UI),N===n.UNSIGNED_SHORT&&(L=n.RGBA16UI),N===n.UNSIGNED_INT&&(L=n.RGBA32UI),N===n.BYTE&&(L=n.RGBA8I),N===n.SHORT&&(L=n.RGBA16I),N===n.INT&&(L=n.RGBA32I)),w===n.RGB&&N===n.UNSIGNED_INT_5_9_9_9_REV&&(L=n.RGB9_E5),w===n.RGBA){let S=R?so:Xe.getTransfer(U);N===n.FLOAT&&(L=n.RGBA32F),N===n.HALF_FLOAT&&(L=n.RGBA16F),N===n.UNSIGNED_BYTE&&(L=S===Ke?n.SRGB8_ALPHA8:n.RGBA8),N===n.UNSIGNED_SHORT_4_4_4_4&&(L=n.RGBA4),N===n.UNSIGNED_SHORT_5_5_5_1&&(L=n.RGB5_A1)}return L!==n.R16F&&L!==n.R32F&&L!==n.RG16F&&L!==n.RG32F&&L!==n.RGBA16F&&L!==n.RGBA32F||e.get("EXT_color_buffer_float"),L}function _(A,w){let N;return A?w===null||w===Pi||w===yr?N=n.DEPTH24_STENCIL8:w===Rn?N=n.DEPTH32F_STENCIL8:w===ss&&(N=n.DEPTH24_STENCIL8,console.warn("DepthTexture: 16 bit depth attachment is not supported with stencil. Using 24-bit attachment.")):w===null||w===Pi||w===yr?N=n.DEPTH_COMPONENT24:w===Rn?N=n.DEPTH_COMPONENT32F:w===ss&&(N=n.DEPTH_COMPONENT16),N}function M(A,w){return f(A)===!0||A.isFramebufferTexture&&A.minFilter!==Kt&&A.minFilter!==Gn?Math.log2(Math.max(w.width,w.height))+1:A.mipmaps!==void 0&&A.mipmaps.length>0?A.mipmaps.length:A.isCompressedTexture&&Array.isArray(A.image)?w.mipmaps.length:1}function T(A){let w=A.target;w.removeEventListener("dispose",T),(function(N){let U=i.get(N);if(U.__webglInit===void 0)return;let R=N.source,L=u.get(R);if(L){let S=L[U.__cacheKey];S.usedTimes--,S.usedTimes===0&&I(N),Object.keys(L).length===0&&u.delete(R)}i.remove(N)})(w),w.isVideoTexture&&h.delete(w)}function C(A){let w=A.target;w.removeEventListener("dispose",C),(function(N){let U=i.get(N);if(N.depthTexture&&(N.depthTexture.dispose(),i.remove(N.depthTexture)),N.isWebGLCubeRenderTarget)for(let L=0;L<6;L++){if(Array.isArray(U.__webglFramebuffer[L]))for(let S=0;S<U.__webglFramebuffer[L].length;S++)n.deleteFramebuffer(U.__webglFramebuffer[L][S]);else n.deleteFramebuffer(U.__webglFramebuffer[L]);U.__webglDepthbuffer&&n.deleteRenderbuffer(U.__webglDepthbuffer[L])}else{if(Array.isArray(U.__webglFramebuffer))for(let L=0;L<U.__webglFramebuffer.length;L++)n.deleteFramebuffer(U.__webglFramebuffer[L]);else n.deleteFramebuffer(U.__webglFramebuffer);if(U.__webglDepthbuffer&&n.deleteRenderbuffer(U.__webglDepthbuffer),U.__webglMultisampledFramebuffer&&n.deleteFramebuffer(U.__webglMultisampledFramebuffer),U.__webglColorRenderbuffer)for(let L=0;L<U.__webglColorRenderbuffer.length;L++)U.__webglColorRenderbuffer[L]&&n.deleteRenderbuffer(U.__webglColorRenderbuffer[L]);U.__webglDepthRenderbuffer&&n.deleteRenderbuffer(U.__webglDepthRenderbuffer)}let R=N.textures;for(let L=0,S=R.length;L<S;L++){let P=i.get(R[L]);P.__webglTexture&&(n.deleteTexture(P.__webglTexture),a.memory.textures--),i.remove(R[L])}i.remove(N)})(w)}function I(A){let w=i.get(A);n.deleteTexture(w.__webglTexture);let N=A.source;delete u.get(N)[w.__cacheKey],a.memory.textures--}let D=0;function B(A,w){let N=i.get(A);if(A.isVideoTexture&&(function(U){let R=a.render.frame;h.get(U)!==R&&(h.set(U,R),U.update())})(A),A.isRenderTargetTexture===!1&&A.version>0&&N.__version!==A.version){let U=A.image;if(U===null)console.warn("THREE.WebGLRenderer: Texture marked for update but no image data found.");else{if(U.complete!==!1)return void Z(N,A,w);console.warn("THREE.WebGLRenderer: Texture marked for update but image is incomplete")}}t.bindTexture(n.TEXTURE_2D,N.__webglTexture,n.TEXTURE0+w)}let O={[Xn]:n.REPEAT,[rs]:n.CLAMP_TO_EDGE,[wl]:n.MIRRORED_REPEAT},z={[Kt]:n.NEAREST,[wm]:n.NEAREST_MIPMAP_NEAREST,[Gs]:n.NEAREST_MIPMAP_LINEAR,[Gn]:n.LINEAR,[Bo]:n.LINEAR_MIPMAP_NEAREST,[dr]:n.LINEAR_MIPMAP_LINEAR},X={[Am]:n.NEVER,[Dm]:n.ALWAYS,[Rm]:n.LESS,[Pm]:n.LEQUAL,[Cm]:n.EQUAL,[Um]:n.GEQUAL,[Im]:n.GREATER,[Lm]:n.NOTEQUAL};function V(A,w){if(w.type!==Rn||e.has("OES_texture_float_linear")!==!1||w.magFilter!==Gn&&w.magFilter!==Bo&&w.magFilter!==Gs&&w.magFilter!==dr&&w.minFilter!==Gn&&w.minFilter!==Bo&&w.minFilter!==Gs&&w.minFilter!==dr||console.warn("THREE.WebGLRenderer: Unable to use linear filtering with floating point textures. OES_texture_float_linear not supported on this device."),n.texParameteri(A,n.TEXTURE_WRAP_S,O[w.wrapS]),n.texParameteri(A,n.TEXTURE_WRAP_T,O[w.wrapT]),A!==n.TEXTURE_3D&&A!==n.TEXTURE_2D_ARRAY||n.texParameteri(A,n.TEXTURE_WRAP_R,O[w.wrapR]),n.texParameteri(A,n.TEXTURE_MAG_FILTER,z[w.magFilter]),n.texParameteri(A,n.TEXTURE_MIN_FILTER,z[w.minFilter]),w.compareFunction&&(n.texParameteri(A,n.TEXTURE_COMPARE_MODE,n.COMPARE_REF_TO_TEXTURE),n.texParameteri(A,n.TEXTURE_COMPARE_FUNC,X[w.compareFunction])),e.has("EXT_texture_filter_anisotropic")===!0){if(w.magFilter===Kt||w.minFilter!==Gs&&w.minFilter!==dr||w.type===Rn&&e.has("OES_texture_float_linear")===!1)return;if(w.anisotropy>1||i.get(w).__currentAnisotropy){let N=e.get("EXT_texture_filter_anisotropic");n.texParameterf(A,N.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(w.anisotropy,r.getMaxAnisotropy())),i.get(w).__currentAnisotropy=w.anisotropy}}}function Y(A,w){let N=!1;A.__webglInit===void 0&&(A.__webglInit=!0,w.addEventListener("dispose",T));let U=w.source,R=u.get(U);R===void 0&&(R={},u.set(U,R));let L=(function(S){let P=[];return P.push(S.wrapS),P.push(S.wrapT),P.push(S.wrapR||0),P.push(S.magFilter),P.push(S.minFilter),P.push(S.anisotropy),P.push(S.internalFormat),P.push(S.format),P.push(S.type),P.push(S.generateMipmaps),P.push(S.premultiplyAlpha),P.push(S.flipY),P.push(S.unpackAlignment),P.push(S.colorSpace),P.join()})(w);if(L!==A.__cacheKey){R[L]===void 0&&(R[L]={texture:n.createTexture(),usedTimes:0},a.memory.textures++,N=!0),R[L].usedTimes++;let S=R[A.__cacheKey];S!==void 0&&(R[A.__cacheKey].usedTimes--,S.usedTimes===0&&I(w)),A.__cacheKey=L,A.__webglTexture=R[L].texture}return N}function Z(A,w,N){let U=n.TEXTURE_2D;(w.isDataArrayTexture||w.isCompressedArrayTexture)&&(U=n.TEXTURE_2D_ARRAY),w.isData3DTexture&&(U=n.TEXTURE_3D);let R=Y(A,w),L=w.source;t.bindTexture(U,A.__webglTexture,n.TEXTURE0+N);let S=i.get(L);if(L.version!==S.__version||R===!0){t.activeTexture(n.TEXTURE0+N);let P=Xe.getPrimaries(Xe.workingColorSpace),H=w.colorSpace===ur?null:Xe.getPrimaries(w.colorSpace),Q=w.colorSpace===ur||P===H?n.NONE:n.BROWSER_DEFAULT_WEBGL;n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,w.flipY),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,w.premultiplyAlpha),n.pixelStorei(n.UNPACK_ALIGNMENT,w.unpackAlignment),n.pixelStorei(n.UNPACK_COLORSPACE_CONVERSION_WEBGL,Q);let k=g(w.image,!1,r.maxTextureSize);k=fe(w,k);let K=s.convert(w.format,w.colorSpace),$=s.convert(w.type),ee,ue=x(w.internalFormat,K,$,w.colorSpace,w.isVideoTexture);V(U,w);let he=w.mipmaps,ye=w.isVideoTexture!==!0,Ae=S.__version===void 0||R===!0,Ve=L.dataReady,Fe=M(w,k);if(w.isDepthTexture)ue=_(w.format===xr,w.type),Ae&&(ye?t.texStorage2D(n.TEXTURE_2D,1,ue,k.width,k.height):t.texImage2D(n.TEXTURE_2D,0,ue,k.width,k.height,0,K,$,null));else if(w.isDataTexture)if(he.length>0){ye&&Ae&&t.texStorage2D(n.TEXTURE_2D,Fe,ue,he[0].width,he[0].height);for(let xe=0,je=he.length;xe<je;xe++)ee=he[xe],ye?Ve&&t.texSubImage2D(n.TEXTURE_2D,xe,0,0,ee.width,ee.height,K,$,ee.data):t.texImage2D(n.TEXTURE_2D,xe,ue,ee.width,ee.height,0,K,$,ee.data);w.generateMipmaps=!1}else ye?(Ae&&t.texStorage2D(n.TEXTURE_2D,Fe,ue,k.width,k.height),Ve&&t.texSubImage2D(n.TEXTURE_2D,0,0,0,k.width,k.height,K,$,k.data)):t.texImage2D(n.TEXTURE_2D,0,ue,k.width,k.height,0,K,$,k.data);else if(w.isCompressedTexture)if(w.isCompressedArrayTexture){ye&&Ae&&t.texStorage3D(n.TEXTURE_2D_ARRAY,Fe,ue,he[0].width,he[0].height,k.depth);for(let xe=0,je=he.length;xe<je;xe++)if(ee=he[xe],w.format!==Cn)if(K!==null)if(ye){if(Ve)if(w.layerUpdates.size>0){let Qe=Td(ee.width,ee.height,w.format,w.type);for(let lt of w.layerUpdates){let me=ee.data.subarray(lt*Qe/ee.data.BYTES_PER_ELEMENT,(lt+1)*Qe/ee.data.BYTES_PER_ELEMENT);t.compressedTexSubImage3D(n.TEXTURE_2D_ARRAY,xe,0,0,lt,ee.width,ee.height,1,K,me)}w.clearLayerUpdates()}else t.compressedTexSubImage3D(n.TEXTURE_2D_ARRAY,xe,0,0,0,ee.width,ee.height,k.depth,K,ee.data)}else t.compressedTexImage3D(n.TEXTURE_2D_ARRAY,xe,ue,ee.width,ee.height,k.depth,0,ee.data,0,0);else console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()");else ye?Ve&&t.texSubImage3D(n.TEXTURE_2D_ARRAY,xe,0,0,0,ee.width,ee.height,k.depth,K,$,ee.data):t.texImage3D(n.TEXTURE_2D_ARRAY,xe,ue,ee.width,ee.height,k.depth,0,K,$,ee.data)}else{ye&&Ae&&t.texStorage2D(n.TEXTURE_2D,Fe,ue,he[0].width,he[0].height);for(let xe=0,je=he.length;xe<je;xe++)ee=he[xe],w.format!==Cn?K!==null?ye?Ve&&t.compressedTexSubImage2D(n.TEXTURE_2D,xe,0,0,ee.width,ee.height,K,ee.data):t.compressedTexImage2D(n.TEXTURE_2D,xe,ue,ee.width,ee.height,0,ee.data):console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()"):ye?Ve&&t.texSubImage2D(n.TEXTURE_2D,xe,0,0,ee.width,ee.height,K,$,ee.data):t.texImage2D(n.TEXTURE_2D,xe,ue,ee.width,ee.height,0,K,$,ee.data)}else if(w.isDataArrayTexture)if(ye){if(Ae&&t.texStorage3D(n.TEXTURE_2D_ARRAY,Fe,ue,k.width,k.height,k.depth),Ve)if(w.layerUpdates.size>0){let xe=Td(k.width,k.height,w.format,w.type);for(let je of w.layerUpdates){let Qe=k.data.subarray(je*xe/k.data.BYTES_PER_ELEMENT,(je+1)*xe/k.data.BYTES_PER_ELEMENT);t.texSubImage3D(n.TEXTURE_2D_ARRAY,0,0,0,je,k.width,k.height,1,K,$,Qe)}w.clearLayerUpdates()}else t.texSubImage3D(n.TEXTURE_2D_ARRAY,0,0,0,0,k.width,k.height,k.depth,K,$,k.data)}else t.texImage3D(n.TEXTURE_2D_ARRAY,0,ue,k.width,k.height,k.depth,0,K,$,k.data);else if(w.isData3DTexture)ye?(Ae&&t.texStorage3D(n.TEXTURE_3D,Fe,ue,k.width,k.height,k.depth),Ve&&t.texSubImage3D(n.TEXTURE_3D,0,0,0,0,k.width,k.height,k.depth,K,$,k.data)):t.texImage3D(n.TEXTURE_3D,0,ue,k.width,k.height,k.depth,0,K,$,k.data);else if(w.isFramebufferTexture){if(Ae)if(ye)t.texStorage2D(n.TEXTURE_2D,Fe,ue,k.width,k.height);else{let xe=k.width,je=k.height;for(let Qe=0;Qe<Fe;Qe++)t.texImage2D(n.TEXTURE_2D,Qe,ue,xe,je,0,K,$,null),xe>>=1,je>>=1}}else if(he.length>0){if(ye&&Ae){let xe=ce(he[0]);t.texStorage2D(n.TEXTURE_2D,Fe,ue,xe.width,xe.height)}for(let xe=0,je=he.length;xe<je;xe++)ee=he[xe],ye?Ve&&t.texSubImage2D(n.TEXTURE_2D,xe,0,0,K,$,ee):t.texImage2D(n.TEXTURE_2D,xe,ue,K,$,ee);w.generateMipmaps=!1}else if(ye){if(Ae){let xe=ce(k);t.texStorage2D(n.TEXTURE_2D,Fe,ue,xe.width,xe.height)}Ve&&t.texSubImage2D(n.TEXTURE_2D,0,0,0,K,$,k)}else t.texImage2D(n.TEXTURE_2D,0,ue,K,$,k);f(w)&&v(U),S.__version=L.version,w.onUpdate&&w.onUpdate(w)}A.__version=w.version}function re(A,w,N,U,R,L){let S=s.convert(N.format,N.colorSpace),P=s.convert(N.type),H=x(N.internalFormat,S,P,N.colorSpace),Q=i.get(w),k=i.get(N);if(k.__renderTarget=w,!Q.__hasExternalTextures){let K=Math.max(1,w.width>>L),$=Math.max(1,w.height>>L);R===n.TEXTURE_3D||R===n.TEXTURE_2D_ARRAY?t.texImage3D(R,L,H,K,$,w.depth,0,S,P,null):t.texImage2D(R,L,H,K,$,0,S,P,null)}t.bindFramebuffer(n.FRAMEBUFFER,A),pe(w)?o.framebufferTexture2DMultisampleEXT(n.FRAMEBUFFER,U,R,k.__webglTexture,0,ae(w)):(R===n.TEXTURE_2D||R>=n.TEXTURE_CUBE_MAP_POSITIVE_X&&R<=n.TEXTURE_CUBE_MAP_NEGATIVE_Z)&&n.framebufferTexture2D(n.FRAMEBUFFER,U,R,k.__webglTexture,L),t.bindFramebuffer(n.FRAMEBUFFER,null)}function ie(A,w,N){if(n.bindRenderbuffer(n.RENDERBUFFER,A),w.depthBuffer){let U=w.depthTexture,R=U&&U.isDepthTexture?U.type:null,L=_(w.stencilBuffer,R),S=w.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,P=ae(w);pe(w)?o.renderbufferStorageMultisampleEXT(n.RENDERBUFFER,P,L,w.width,w.height):N?n.renderbufferStorageMultisample(n.RENDERBUFFER,P,L,w.width,w.height):n.renderbufferStorage(n.RENDERBUFFER,L,w.width,w.height),n.framebufferRenderbuffer(n.FRAMEBUFFER,S,n.RENDERBUFFER,A)}else{let U=w.textures;for(let R=0;R<U.length;R++){let L=U[R],S=s.convert(L.format,L.colorSpace),P=s.convert(L.type),H=x(L.internalFormat,S,P,L.colorSpace),Q=ae(w);N&&pe(w)===!1?n.renderbufferStorageMultisample(n.RENDERBUFFER,Q,H,w.width,w.height):pe(w)?o.renderbufferStorageMultisampleEXT(n.RENDERBUFFER,Q,H,w.width,w.height):n.renderbufferStorage(n.RENDERBUFFER,H,w.width,w.height)}}n.bindRenderbuffer(n.RENDERBUFFER,null)}function ge(A){let w=i.get(A),N=A.isWebGLCubeRenderTarget===!0;if(w.__boundDepthTexture!==A.depthTexture){let U=A.depthTexture;if(w.__depthDisposeCallback&&w.__depthDisposeCallback(),U){let R=()=>{delete w.__boundDepthTexture,delete w.__depthDisposeCallback,U.removeEventListener("dispose",R)};U.addEventListener("dispose",R),w.__depthDisposeCallback=R}w.__boundDepthTexture=U}if(A.depthTexture&&!w.__autoAllocateDepthBuffer){if(N)throw new Error("target.depthTexture not supported in Cube render targets");(function(U,R){if(R&&R.isWebGLCubeRenderTarget)throw new Error("Depth Texture with cube render targets is not supported");if(t.bindFramebuffer(n.FRAMEBUFFER,U),!R.depthTexture||!R.depthTexture.isDepthTexture)throw new Error("renderTarget.depthTexture must be an instance of THREE.DepthTexture");let L=i.get(R.depthTexture);L.__renderTarget=R,L.__webglTexture&&R.depthTexture.image.width===R.width&&R.depthTexture.image.height===R.height||(R.depthTexture.image.width=R.width,R.depthTexture.image.height=R.height,R.depthTexture.needsUpdate=!0),B(R.depthTexture,0);let S=L.__webglTexture,P=ae(R);if(R.depthTexture.format===as)pe(R)?o.framebufferTexture2DMultisampleEXT(n.FRAMEBUFFER,n.DEPTH_ATTACHMENT,n.TEXTURE_2D,S,0,P):n.framebufferTexture2D(n.FRAMEBUFFER,n.DEPTH_ATTACHMENT,n.TEXTURE_2D,S,0);else{if(R.depthTexture.format!==xr)throw new Error("Unknown depthTexture format");pe(R)?o.framebufferTexture2DMultisampleEXT(n.FRAMEBUFFER,n.DEPTH_STENCIL_ATTACHMENT,n.TEXTURE_2D,S,0,P):n.framebufferTexture2D(n.FRAMEBUFFER,n.DEPTH_STENCIL_ATTACHMENT,n.TEXTURE_2D,S,0)}})(w.__webglFramebuffer,A)}else if(N){w.__webglDepthbuffer=[];for(let U=0;U<6;U++)if(t.bindFramebuffer(n.FRAMEBUFFER,w.__webglFramebuffer[U]),w.__webglDepthbuffer[U]===void 0)w.__webglDepthbuffer[U]=n.createRenderbuffer(),ie(w.__webglDepthbuffer[U],A,!1);else{let R=A.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,L=w.__webglDepthbuffer[U];n.bindRenderbuffer(n.RENDERBUFFER,L),n.framebufferRenderbuffer(n.FRAMEBUFFER,R,n.RENDERBUFFER,L)}}else if(t.bindFramebuffer(n.FRAMEBUFFER,w.__webglFramebuffer),w.__webglDepthbuffer===void 0)w.__webglDepthbuffer=n.createRenderbuffer(),ie(w.__webglDepthbuffer,A,!1);else{let U=A.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,R=w.__webglDepthbuffer;n.bindRenderbuffer(n.RENDERBUFFER,R),n.framebufferRenderbuffer(n.FRAMEBUFFER,U,n.RENDERBUFFER,R)}t.bindFramebuffer(n.FRAMEBUFFER,null)}let _e=[],te=[];function ae(A){return Math.min(r.maxSamples,A.samples)}function pe(A){let w=i.get(A);return A.samples>0&&e.has("WEBGL_multisampled_render_to_texture")===!0&&w.__useRenderToTexture!==!1}function fe(A,w){let N=A.colorSpace,U=A.format,R=A.type;return A.isCompressedTexture===!0||A.isVideoTexture===!0||N!==Ar&&N!==ur&&(Xe.getTransfer(N)===Ke?U===Cn&&R===li||console.warn("THREE.WebGLTextures: sRGB encoded textures have to use RGBAFormat and UnsignedByteType."):console.error("THREE.WebGLTextures: Unsupported texture color space:",N)),w}function ce(A){return typeof HTMLImageElement<"u"&&A instanceof HTMLImageElement?(c.width=A.naturalWidth||A.width,c.height=A.naturalHeight||A.height):typeof VideoFrame<"u"&&A instanceof VideoFrame?(c.width=A.displayWidth,c.height=A.displayHeight):(c.width=A.width,c.height=A.height),c}this.allocateTextureUnit=function(){let A=D;return A>=r.maxTextures&&console.warn("THREE.WebGLTextures: Trying to use "+A+" texture units while this GPU supports only "+r.maxTextures),D+=1,A},this.resetTextureUnits=function(){D=0},this.setTexture2D=B,this.setTexture2DArray=function(A,w){let N=i.get(A);A.version>0&&N.__version!==A.version?Z(N,A,w):t.bindTexture(n.TEXTURE_2D_ARRAY,N.__webglTexture,n.TEXTURE0+w)},this.setTexture3D=function(A,w){let N=i.get(A);A.version>0&&N.__version!==A.version?Z(N,A,w):t.bindTexture(n.TEXTURE_3D,N.__webglTexture,n.TEXTURE0+w)},this.setTextureCube=function(A,w){let N=i.get(A);A.version>0&&N.__version!==A.version?(function(U,R,L){if(R.image.length!==6)return;let S=Y(U,R),P=R.source;t.bindTexture(n.TEXTURE_CUBE_MAP,U.__webglTexture,n.TEXTURE0+L);let H=i.get(P);if(P.version!==H.__version||S===!0){t.activeTexture(n.TEXTURE0+L);let Q=Xe.getPrimaries(Xe.workingColorSpace),k=R.colorSpace===ur?null:Xe.getPrimaries(R.colorSpace),K=R.colorSpace===ur||Q===k?n.NONE:n.BROWSER_DEFAULT_WEBGL;n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,R.flipY),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,R.premultiplyAlpha),n.pixelStorei(n.UNPACK_ALIGNMENT,R.unpackAlignment),n.pixelStorei(n.UNPACK_COLORSPACE_CONVERSION_WEBGL,K);let $=R.isCompressedTexture||R.image[0].isCompressedTexture,ee=R.image[0]&&R.image[0].isDataTexture,ue=[];for(let me=0;me<6;me++)ue[me]=$||ee?ee?R.image[me].image:R.image[me]:g(R.image[me],!0,r.maxCubemapSize),ue[me]=fe(R,ue[me]);let he=ue[0],ye=s.convert(R.format,R.colorSpace),Ae=s.convert(R.type),Ve=x(R.internalFormat,ye,Ae,R.colorSpace),Fe=R.isVideoTexture!==!0,xe=H.__version===void 0||S===!0,je=P.dataReady,Qe,lt=M(R,he);if(V(n.TEXTURE_CUBE_MAP,R),$){Fe&&xe&&t.texStorage2D(n.TEXTURE_CUBE_MAP,lt,Ve,he.width,he.height);for(let me=0;me<6;me++){Qe=ue[me].mipmaps;for(let ke=0;ke<Qe.length;ke++){let Je=Qe[ke];R.format!==Cn?ye!==null?Fe?je&&t.compressedTexSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,ke,0,0,Je.width,Je.height,ye,Je.data):t.compressedTexImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,ke,Ve,Je.width,Je.height,0,Je.data):console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .setTextureCube()"):Fe?je&&t.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,ke,0,0,Je.width,Je.height,ye,Ae,Je.data):t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,ke,Ve,Je.width,Je.height,0,ye,Ae,Je.data)}}}else{if(Qe=R.mipmaps,Fe&&xe){Qe.length>0&&lt++;let me=ce(ue[0]);t.texStorage2D(n.TEXTURE_CUBE_MAP,lt,Ve,me.width,me.height)}for(let me=0;me<6;me++)if(ee){Fe?je&&t.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,0,0,0,ue[me].width,ue[me].height,ye,Ae,ue[me].data):t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,0,Ve,ue[me].width,ue[me].height,0,ye,Ae,ue[me].data);for(let ke=0;ke<Qe.length;ke++){let Je=Qe[ke].image[me].image;Fe?je&&t.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,ke+1,0,0,Je.width,Je.height,ye,Ae,Je.data):t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,ke+1,Ve,Je.width,Je.height,0,ye,Ae,Je.data)}}else{Fe?je&&t.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,0,0,0,ye,Ae,ue[me]):t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,0,Ve,ye,Ae,ue[me]);for(let ke=0;ke<Qe.length;ke++){let Je=Qe[ke];Fe?je&&t.texSubImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,ke+1,0,0,ye,Ae,Je.image[me]):t.texImage2D(n.TEXTURE_CUBE_MAP_POSITIVE_X+me,ke+1,Ve,ye,Ae,Je.image[me])}}}f(R)&&v(n.TEXTURE_CUBE_MAP),H.__version=P.version,R.onUpdate&&R.onUpdate(R)}U.__version=R.version})(N,A,w):t.bindTexture(n.TEXTURE_CUBE_MAP,N.__webglTexture,n.TEXTURE0+w)},this.rebindTextures=function(A,w,N){let U=i.get(A);w!==void 0&&re(U.__webglFramebuffer,A,A.texture,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,0),N!==void 0&&ge(A)},this.setupRenderTarget=function(A){let w=A.texture,N=i.get(A),U=i.get(w);A.addEventListener("dispose",C);let R=A.textures,L=A.isWebGLCubeRenderTarget===!0,S=R.length>1;if(S||(U.__webglTexture===void 0&&(U.__webglTexture=n.createTexture()),U.__version=w.version,a.memory.textures++),L){N.__webglFramebuffer=[];for(let P=0;P<6;P++)if(w.mipmaps&&w.mipmaps.length>0){N.__webglFramebuffer[P]=[];for(let H=0;H<w.mipmaps.length;H++)N.__webglFramebuffer[P][H]=n.createFramebuffer()}else N.__webglFramebuffer[P]=n.createFramebuffer()}else{if(w.mipmaps&&w.mipmaps.length>0){N.__webglFramebuffer=[];for(let P=0;P<w.mipmaps.length;P++)N.__webglFramebuffer[P]=n.createFramebuffer()}else N.__webglFramebuffer=n.createFramebuffer();if(S)for(let P=0,H=R.length;P<H;P++){let Q=i.get(R[P]);Q.__webglTexture===void 0&&(Q.__webglTexture=n.createTexture(),a.memory.textures++)}if(A.samples>0&&pe(A)===!1){N.__webglMultisampledFramebuffer=n.createFramebuffer(),N.__webglColorRenderbuffer=[],t.bindFramebuffer(n.FRAMEBUFFER,N.__webglMultisampledFramebuffer);for(let P=0;P<R.length;P++){let H=R[P];N.__webglColorRenderbuffer[P]=n.createRenderbuffer(),n.bindRenderbuffer(n.RENDERBUFFER,N.__webglColorRenderbuffer[P]);let Q=s.convert(H.format,H.colorSpace),k=s.convert(H.type),K=x(H.internalFormat,Q,k,H.colorSpace,A.isXRRenderTarget===!0),$=ae(A);n.renderbufferStorageMultisample(n.RENDERBUFFER,$,K,A.width,A.height),n.framebufferRenderbuffer(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0+P,n.RENDERBUFFER,N.__webglColorRenderbuffer[P])}n.bindRenderbuffer(n.RENDERBUFFER,null),A.depthBuffer&&(N.__webglDepthRenderbuffer=n.createRenderbuffer(),ie(N.__webglDepthRenderbuffer,A,!0)),t.bindFramebuffer(n.FRAMEBUFFER,null)}}if(L){t.bindTexture(n.TEXTURE_CUBE_MAP,U.__webglTexture),V(n.TEXTURE_CUBE_MAP,w);for(let P=0;P<6;P++)if(w.mipmaps&&w.mipmaps.length>0)for(let H=0;H<w.mipmaps.length;H++)re(N.__webglFramebuffer[P][H],A,w,n.COLOR_ATTACHMENT0,n.TEXTURE_CUBE_MAP_POSITIVE_X+P,H);else re(N.__webglFramebuffer[P],A,w,n.COLOR_ATTACHMENT0,n.TEXTURE_CUBE_MAP_POSITIVE_X+P,0);f(w)&&v(n.TEXTURE_CUBE_MAP),t.unbindTexture()}else if(S){for(let P=0,H=R.length;P<H;P++){let Q=R[P],k=i.get(Q);t.bindTexture(n.TEXTURE_2D,k.__webglTexture),V(n.TEXTURE_2D,Q),re(N.__webglFramebuffer,A,Q,n.COLOR_ATTACHMENT0+P,n.TEXTURE_2D,0),f(Q)&&v(n.TEXTURE_2D)}t.unbindTexture()}else{let P=n.TEXTURE_2D;if((A.isWebGL3DRenderTarget||A.isWebGLArrayRenderTarget)&&(P=A.isWebGL3DRenderTarget?n.TEXTURE_3D:n.TEXTURE_2D_ARRAY),t.bindTexture(P,U.__webglTexture),V(P,w),w.mipmaps&&w.mipmaps.length>0)for(let H=0;H<w.mipmaps.length;H++)re(N.__webglFramebuffer[H],A,w,n.COLOR_ATTACHMENT0,P,H);else re(N.__webglFramebuffer,A,w,n.COLOR_ATTACHMENT0,P,0);f(w)&&v(P),t.unbindTexture()}A.depthBuffer&&ge(A)},this.updateRenderTargetMipmap=function(A){let w=A.textures;for(let N=0,U=w.length;N<U;N++){let R=w[N];if(f(R)){let L=y(A),S=i.get(R).__webglTexture;t.bindTexture(L,S),v(L),t.unbindTexture()}}},this.updateMultisampleRenderTarget=function(A){if(A.samples>0){if(pe(A)===!1){let w=A.textures,N=A.width,U=A.height,R=n.COLOR_BUFFER_BIT,L=A.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT,S=i.get(A),P=w.length>1;if(P)for(let H=0;H<w.length;H++)t.bindFramebuffer(n.FRAMEBUFFER,S.__webglMultisampledFramebuffer),n.framebufferRenderbuffer(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0+H,n.RENDERBUFFER,null),t.bindFramebuffer(n.FRAMEBUFFER,S.__webglFramebuffer),n.framebufferTexture2D(n.DRAW_FRAMEBUFFER,n.COLOR_ATTACHMENT0+H,n.TEXTURE_2D,null,0);t.bindFramebuffer(n.READ_FRAMEBUFFER,S.__webglMultisampledFramebuffer),t.bindFramebuffer(n.DRAW_FRAMEBUFFER,S.__webglFramebuffer);for(let H=0;H<w.length;H++){if(A.resolveDepthBuffer&&(A.depthBuffer&&(R|=n.DEPTH_BUFFER_BIT),A.stencilBuffer&&A.resolveStencilBuffer&&(R|=n.STENCIL_BUFFER_BIT)),P){n.framebufferRenderbuffer(n.READ_FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.RENDERBUFFER,S.__webglColorRenderbuffer[H]);let Q=i.get(w[H]).__webglTexture;n.framebufferTexture2D(n.DRAW_FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,Q,0)}n.blitFramebuffer(0,0,N,U,0,0,N,U,R,n.NEAREST),l===!0&&(_e.length=0,te.length=0,_e.push(n.COLOR_ATTACHMENT0+H),A.depthBuffer&&A.resolveDepthBuffer===!1&&(_e.push(L),te.push(L),n.invalidateFramebuffer(n.DRAW_FRAMEBUFFER,te)),n.invalidateFramebuffer(n.READ_FRAMEBUFFER,_e))}if(t.bindFramebuffer(n.READ_FRAMEBUFFER,null),t.bindFramebuffer(n.DRAW_FRAMEBUFFER,null),P)for(let H=0;H<w.length;H++){t.bindFramebuffer(n.FRAMEBUFFER,S.__webglMultisampledFramebuffer),n.framebufferRenderbuffer(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0+H,n.RENDERBUFFER,S.__webglColorRenderbuffer[H]);let Q=i.get(w[H]).__webglTexture;t.bindFramebuffer(n.FRAMEBUFFER,S.__webglFramebuffer),n.framebufferTexture2D(n.DRAW_FRAMEBUFFER,n.COLOR_ATTACHMENT0+H,n.TEXTURE_2D,Q,0)}t.bindFramebuffer(n.DRAW_FRAMEBUFFER,S.__webglMultisampledFramebuffer)}else if(A.depthBuffer&&A.resolveDepthBuffer===!1&&l){let w=A.stencilBuffer?n.DEPTH_STENCIL_ATTACHMENT:n.DEPTH_ATTACHMENT;n.invalidateFramebuffer(n.DRAW_FRAMEBUFFER,[w])}}},this.setupDepthRenderbuffer=ge,this.setupFrameBufferTexture=re,this.useMultisampledRTT=pe}function b0(n,e){return{convert:function(t,i=""){let r,s=Xe.getTransfer(i);if(t===li)return n.UNSIGNED_BYTE;if(t===Qc)return n.UNSIGNED_SHORT_4_4_4_4;if(t===eh)return n.UNSIGNED_SHORT_5_5_5_1;if(t===Yd)return n.UNSIGNED_INT_5_9_9_9_REV;if(t===jd)return n.BYTE;if(t===qd)return n.SHORT;if(t===ss)return n.UNSIGNED_SHORT;if(t===Jc)return n.INT;if(t===Pi)return n.UNSIGNED_INT;if(t===Rn)return n.FLOAT;if(t===_s)return n.HALF_FLOAT;if(t===$d)return n.ALPHA;if(t===Kd)return n.RGB;if(t===Cn)return n.RGBA;if(t===Zd)return n.LUMINANCE;if(t===Jd)return n.LUMINANCE_ALPHA;if(t===as)return n.DEPTH_COMPONENT;if(t===xr)return n.DEPTH_STENCIL;if(t===th)return n.RED;if(t===nh)return n.RED_INTEGER;if(t===Qd)return n.RG;if(t===ih)return n.RG_INTEGER;if(t===rh)return n.RGBA_INTEGER;if(t===ba||t===Sa||t===Ta||t===Ea)if(s===Ke){if(r=e.get("WEBGL_compressed_texture_s3tc_srgb"),r===null)return null;if(t===ba)return r.COMPRESSED_SRGB_S3TC_DXT1_EXT;if(t===Sa)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT;if(t===Ta)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT;if(t===Ea)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT}else{if(r=e.get("WEBGL_compressed_texture_s3tc"),r===null)return null;if(t===ba)return r.COMPRESSED_RGB_S3TC_DXT1_EXT;if(t===Sa)return r.COMPRESSED_RGBA_S3TC_DXT1_EXT;if(t===Ta)return r.COMPRESSED_RGBA_S3TC_DXT3_EXT;if(t===Ea)return r.COMPRESSED_RGBA_S3TC_DXT5_EXT}if(t===Al||t===Rl||t===Cl||t===Pl){if(r=e.get("WEBGL_compressed_texture_pvrtc"),r===null)return null;if(t===Al)return r.COMPRESSED_RGB_PVRTC_4BPPV1_IMG;if(t===Rl)return r.COMPRESSED_RGB_PVRTC_2BPPV1_IMG;if(t===Cl)return r.COMPRESSED_RGBA_PVRTC_4BPPV1_IMG;if(t===Pl)return r.COMPRESSED_RGBA_PVRTC_2BPPV1_IMG}if(t===Il||t===Ll||t===Ul){if(r=e.get("WEBGL_compressed_texture_etc"),r===null)return null;if(t===Il||t===Ll)return s===Ke?r.COMPRESSED_SRGB8_ETC2:r.COMPRESSED_RGB8_ETC2;if(t===Ul)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC:r.COMPRESSED_RGBA8_ETC2_EAC}if(t===Dl||t===Nl||t===Ol||t===zl||t===Fl||t===Bl||t===kl||t===Hl||t===Gl||t===Vl||t===Wl||t===Xl||t===jl||t===ql){if(r=e.get("WEBGL_compressed_texture_astc"),r===null)return null;if(t===Dl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR:r.COMPRESSED_RGBA_ASTC_4x4_KHR;if(t===Nl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_5x4_KHR:r.COMPRESSED_RGBA_ASTC_5x4_KHR;if(t===Ol)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_5x5_KHR:r.COMPRESSED_RGBA_ASTC_5x5_KHR;if(t===zl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_6x5_KHR:r.COMPRESSED_RGBA_ASTC_6x5_KHR;if(t===Fl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_6x6_KHR:r.COMPRESSED_RGBA_ASTC_6x6_KHR;if(t===Bl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x5_KHR:r.COMPRESSED_RGBA_ASTC_8x5_KHR;if(t===kl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x6_KHR:r.COMPRESSED_RGBA_ASTC_8x6_KHR;if(t===Hl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x8_KHR:r.COMPRESSED_RGBA_ASTC_8x8_KHR;if(t===Gl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x5_KHR:r.COMPRESSED_RGBA_ASTC_10x5_KHR;if(t===Vl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x6_KHR:r.COMPRESSED_RGBA_ASTC_10x6_KHR;if(t===Wl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x8_KHR:r.COMPRESSED_RGBA_ASTC_10x8_KHR;if(t===Xl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x10_KHR:r.COMPRESSED_RGBA_ASTC_10x10_KHR;if(t===jl)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_12x10_KHR:r.COMPRESSED_RGBA_ASTC_12x10_KHR;if(t===ql)return s===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_12x12_KHR:r.COMPRESSED_RGBA_ASTC_12x12_KHR}if(t===wa||t===Yl||t===$l){if(r=e.get("EXT_texture_compression_bptc"),r===null)return null;if(t===wa)return s===Ke?r.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT:r.COMPRESSED_RGBA_BPTC_UNORM_EXT;if(t===Yl)return r.COMPRESSED_RGB_BPTC_SIGNED_FLOAT_EXT;if(t===$l)return r.COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT}if(t===ep||t===Kl||t===Zl||t===Jl){if(r=e.get("EXT_texture_compression_rgtc"),r===null)return null;if(t===wa)return r.COMPRESSED_RED_RGTC1_EXT;if(t===Kl)return r.COMPRESSED_SIGNED_RED_RGTC1_EXT;if(t===Zl)return r.COMPRESSED_RED_GREEN_RGTC2_EXT;if(t===Jl)return r.COMPRESSED_SIGNED_RED_GREEN_RGTC2_EXT}return t===yr?n.UNSIGNED_INT_24_8:n[t]!==void 0?n[t]:null}}}var mc=class extends Ut{constructor(e=[]){super(),this.isArrayCamera=!0,this.cameras=e}},rt=class extends Pt{constructor(){super(),this.isGroup=!0,this.type="Group"}},S0={type:"move"},ts=class{constructor(){this._targetRay=null,this._grip=null,this._hand=null}getHandSpace(){return this._hand===null&&(this._hand=new rt,this._hand.matrixAutoUpdate=!1,this._hand.visible=!1,this._hand.joints={},this._hand.inputState={pinching:!1}),this._hand}getTargetRaySpace(){return this._targetRay===null&&(this._targetRay=new rt,this._targetRay.matrixAutoUpdate=!1,this._targetRay.visible=!1,this._targetRay.hasLinearVelocity=!1,this._targetRay.linearVelocity=new b,this._targetRay.hasAngularVelocity=!1,this._targetRay.angularVelocity=new b),this._targetRay}getGripSpace(){return this._grip===null&&(this._grip=new rt,this._grip.matrixAutoUpdate=!1,this._grip.visible=!1,this._grip.hasLinearVelocity=!1,this._grip.linearVelocity=new b,this._grip.hasAngularVelocity=!1,this._grip.angularVelocity=new b),this._grip}dispatchEvent(e){return this._targetRay!==null&&this._targetRay.dispatchEvent(e),this._grip!==null&&this._grip.dispatchEvent(e),this._hand!==null&&this._hand.dispatchEvent(e),this}connect(e){if(e&&e.hand){let t=this._hand;if(t)for(let i of e.hand.values())this._getHandJoint(t,i)}return this.dispatchEvent({type:"connected",data:e}),this}disconnect(e){return this.dispatchEvent({type:"disconnected",data:e}),this._targetRay!==null&&(this._targetRay.visible=!1),this._grip!==null&&(this._grip.visible=!1),this._hand!==null&&(this._hand.visible=!1),this}update(e,t,i){let r=null,s=null,a=null,o=this._targetRay,l=this._grip,c=this._hand;if(e&&t.session.visibilityState!=="visible-blurred"){if(c&&e.hand){a=!0;for(let g of e.hand.values()){let f=t.getJointPose(g,i),v=this._getHandJoint(c,g);f!==null&&(v.matrix.fromArray(f.transform.matrix),v.matrix.decompose(v.position,v.rotation,v.scale),v.matrixWorldNeedsUpdate=!0,v.jointRadius=f.radius),v.visible=f!==null}let h=c.joints["index-finger-tip"],d=c.joints["thumb-tip"],u=h.position.distanceTo(d.position),p=.02,m=.005;c.inputState.pinching&&u>p+m?(c.inputState.pinching=!1,this.dispatchEvent({type:"pinchend",handedness:e.handedness,target:this})):!c.inputState.pinching&&u<=p-m&&(c.inputState.pinching=!0,this.dispatchEvent({type:"pinchstart",handedness:e.handedness,target:this}))}else l!==null&&e.gripSpace&&(s=t.getPose(e.gripSpace,i),s!==null&&(l.matrix.fromArray(s.transform.matrix),l.matrix.decompose(l.position,l.rotation,l.scale),l.matrixWorldNeedsUpdate=!0,s.linearVelocity?(l.hasLinearVelocity=!0,l.linearVelocity.copy(s.linearVelocity)):l.hasLinearVelocity=!1,s.angularVelocity?(l.hasAngularVelocity=!0,l.angularVelocity.copy(s.angularVelocity)):l.hasAngularVelocity=!1));o!==null&&(r=t.getPose(e.targetRaySpace,i),r===null&&s!==null&&(r=s),r!==null&&(o.matrix.fromArray(r.transform.matrix),o.matrix.decompose(o.position,o.rotation,o.scale),o.matrixWorldNeedsUpdate=!0,r.linearVelocity?(o.hasLinearVelocity=!0,o.linearVelocity.copy(r.linearVelocity)):o.hasLinearVelocity=!1,r.angularVelocity?(o.hasAngularVelocity=!0,o.angularVelocity.copy(r.angularVelocity)):o.hasAngularVelocity=!1,this.dispatchEvent(S0)))}return o!==null&&(o.visible=r!==null),l!==null&&(l.visible=s!==null),c!==null&&(c.visible=a!==null),this}_getHandJoint(e,t){if(e.joints[t.jointName]===void 0){let i=new rt;i.matrixAutoUpdate=!1,i.visible=!1,e.joints[t.jointName]=i,e.add(i)}return e.joints[t.jointName]}},gc=class{constructor(){this.texture=null,this.mesh=null,this.depthNear=0,this.depthFar=0}init(e,t,i){if(this.texture===null){let r=new Gt;e.properties.get(r).__webglTexture=t.texture,t.depthNear==i.depthNear&&t.depthFar==i.depthFar||(this.depthNear=t.depthNear,this.depthFar=t.depthFar),this.texture=r}}getMesh(e){if(this.texture!==null&&this.mesh===null){let t=e.cameras[0].viewport,i=new Dt({vertexShader:`
void main() {

	gl_Position = vec4( position, 1.0 );

}`,fragmentShader:`
uniform sampler2DArray depthColor;
uniform float depthWidth;
uniform float depthHeight;

void main() {

	vec2 coord = vec2( gl_FragCoord.x / depthWidth, gl_FragCoord.y / depthHeight );

	if ( coord.x >= 1.0 ) {

		gl_FragDepth = texture( depthColor, vec3( coord.x - 1.0, coord.y, 1 ) ).r;

	} else {

		gl_FragDepth = texture( depthColor, vec3( coord.x, coord.y, 0 ) ).r;

	}

}`,uniforms:{depthColor:{value:this.texture},depthWidth:{value:t.z},depthHeight:{value:t.w}}});this.mesh=new oe(new dt(20,20),i)}return this.mesh}reset(){this.texture=null,this.mesh=null}getDepthTexture(){return this.texture}},vc=class extends ci{constructor(e,t){super();let i=this,r=null,s=1,a=null,o="local-floor",l=1,c=null,h=null,d=null,u=null,p=null,m=null,g=new gc,f=t.getContextAttributes(),v=null,y=null,x=[],_=[],M=new ne,T=null,C=new Ut;C.viewport=new Ye;let I=new Ut;I.viewport=new Ye;let D=[C,I],B=new mc,O=null,z=null;function X(te){let ae=_.indexOf(te.inputSource);if(ae===-1)return;let pe=x[ae];pe!==void 0&&(pe.update(te.inputSource,te.frame,c||a),pe.dispatchEvent({type:te.type,data:te.inputSource}))}function V(){r.removeEventListener("select",X),r.removeEventListener("selectstart",X),r.removeEventListener("selectend",X),r.removeEventListener("squeeze",X),r.removeEventListener("squeezestart",X),r.removeEventListener("squeezeend",X),r.removeEventListener("end",V),r.removeEventListener("inputsourceschange",Y);for(let te=0;te<x.length;te++){let ae=_[te];ae!==null&&(_[te]=null,x[te].disconnect(ae))}O=null,z=null,g.reset(),e.setRenderTarget(v),p=null,u=null,d=null,r=null,y=null,_e.stop(),i.isPresenting=!1,e.setPixelRatio(T),e.setSize(M.width,M.height,!1),i.dispatchEvent({type:"sessionend"})}function Y(te){for(let ae=0;ae<te.removed.length;ae++){let pe=te.removed[ae],fe=_.indexOf(pe);fe>=0&&(_[fe]=null,x[fe].disconnect(pe))}for(let ae=0;ae<te.added.length;ae++){let pe=te.added[ae],fe=_.indexOf(pe);if(fe===-1){for(let A=0;A<x.length;A++){if(A>=_.length){_.push(pe),fe=A;break}if(_[A]===null){_[A]=pe,fe=A;break}}if(fe===-1)break}let ce=x[fe];ce&&ce.connect(pe)}}this.cameraAutoUpdate=!0,this.enabled=!1,this.isPresenting=!1,this.getController=function(te){let ae=x[te];return ae===void 0&&(ae=new ts,x[te]=ae),ae.getTargetRaySpace()},this.getControllerGrip=function(te){let ae=x[te];return ae===void 0&&(ae=new ts,x[te]=ae),ae.getGripSpace()},this.getHand=function(te){let ae=x[te];return ae===void 0&&(ae=new ts,x[te]=ae),ae.getHandSpace()},this.setFramebufferScaleFactor=function(te){s=te,i.isPresenting===!0&&console.warn("THREE.WebXRManager: Cannot change framebuffer scale while presenting.")},this.setReferenceSpaceType=function(te){o=te,i.isPresenting===!0&&console.warn("THREE.WebXRManager: Cannot change reference space type while presenting.")},this.getReferenceSpace=function(){return c||a},this.setReferenceSpace=function(te){c=te},this.getBaseLayer=function(){return u!==null?u:p},this.getBinding=function(){return d},this.getFrame=function(){return m},this.getSession=function(){return r},this.setSession=async function(te){if(r=te,r!==null){if(v=e.getRenderTarget(),r.addEventListener("select",X),r.addEventListener("selectstart",X),r.addEventListener("selectend",X),r.addEventListener("squeeze",X),r.addEventListener("squeezestart",X),r.addEventListener("squeezeend",X),r.addEventListener("end",V),r.addEventListener("inputsourceschange",Y),f.xrCompatible!==!0&&await t.makeXRCompatible(),T=e.getPixelRatio(),e.getSize(M),r.renderState.layers===void 0){let ae={antialias:f.antialias,alpha:!0,depth:f.depth,stencil:f.stencil,framebufferScaleFactor:s};p=new XRWebGLLayer(r,t,ae),r.updateRenderState({baseLayer:p}),e.setPixelRatio(1),e.setSize(p.framebufferWidth,p.framebufferHeight,!1),y=new jn(p.framebufferWidth,p.framebufferHeight,{format:Cn,type:li,colorSpace:e.outputColorSpace,stencilBuffer:f.stencil})}else{let ae=null,pe=null,fe=null;f.depth&&(fe=f.stencil?t.DEPTH24_STENCIL8:t.DEPTH_COMPONENT24,ae=f.stencil?xr:as,pe=f.stencil?yr:Pi);let ce={colorFormat:t.RGBA8,depthFormat:fe,scaleFactor:s};d=new XRWebGLBinding(r,t),u=d.createProjectionLayer(ce),r.updateRenderState({layers:[u]}),e.setPixelRatio(1),e.setSize(u.textureWidth,u.textureHeight,!1),y=new jn(u.textureWidth,u.textureHeight,{format:Cn,type:li,depthTexture:new Fa(u.textureWidth,u.textureHeight,pe,void 0,void 0,void 0,void 0,void 0,void 0,ae),stencilBuffer:f.stencil,colorSpace:e.outputColorSpace,samples:f.antialias?4:0,resolveDepthBuffer:u.ignoreDepthValues===!1})}y.isXRRenderTarget=!0,this.setFoveation(l),c=null,a=await r.requestReferenceSpace(o),_e.setContext(r),_e.start(),i.isPresenting=!0,i.dispatchEvent({type:"sessionstart"})}},this.getEnvironmentBlendMode=function(){if(r!==null)return r.environmentBlendMode},this.getDepthTexture=function(){return g.getDepthTexture()};let Z=new b,re=new b;function ie(te,ae){ae===null?te.matrixWorld.copy(te.matrix):te.matrixWorld.multiplyMatrices(ae.matrixWorld,te.matrix),te.matrixWorldInverse.copy(te.matrixWorld).invert()}this.updateCamera=function(te){if(r===null)return;let ae=te.near,pe=te.far;g.texture!==null&&(g.depthNear>0&&(ae=g.depthNear),g.depthFar>0&&(pe=g.depthFar)),B.near=I.near=C.near=ae,B.far=I.far=C.far=pe,O===B.near&&z===B.far||(r.updateRenderState({depthNear:B.near,depthFar:B.far}),O=B.near,z=B.far),C.layers.mask=2|te.layers.mask,I.layers.mask=4|te.layers.mask,B.layers.mask=C.layers.mask|I.layers.mask;let fe=te.parent,ce=B.cameras;ie(B,fe);for(let A=0;A<ce.length;A++)ie(ce[A],fe);ce.length===2?(function(A,w,N){Z.setFromMatrixPosition(w.matrixWorld),re.setFromMatrixPosition(N.matrixWorld);let U=Z.distanceTo(re),R=w.projectionMatrix.elements,L=N.projectionMatrix.elements,S=R[14]/(R[10]-1),P=R[14]/(R[10]+1),H=(R[9]+1)/R[5],Q=(R[9]-1)/R[5],k=(R[8]-1)/R[0],K=(L[8]+1)/L[0],$=S*k,ee=S*K,ue=U/(-k+K),he=ue*-k;if(w.matrixWorld.decompose(A.position,A.quaternion,A.scale),A.translateX(he),A.translateZ(ue),A.matrixWorld.compose(A.position,A.quaternion,A.scale),A.matrixWorldInverse.copy(A.matrixWorld).invert(),R[10]===-1)A.projectionMatrix.copy(w.projectionMatrix),A.projectionMatrixInverse.copy(w.projectionMatrixInverse);else{let ye=S+ue,Ae=P+ue,Ve=$-he,Fe=ee+(U-he),xe=H*P/Ae*ye,je=Q*P/Ae*ye;A.projectionMatrix.makePerspective(Ve,Fe,xe,je,ye,Ae),A.projectionMatrixInverse.copy(A.projectionMatrix).invert()}})(B,C,I):B.projectionMatrix.copy(C.projectionMatrix),(function(A,w,N){N===null?A.matrix.copy(w.matrixWorld):(A.matrix.copy(N.matrixWorld),A.matrix.invert(),A.matrix.multiply(w.matrixWorld)),A.matrix.decompose(A.position,A.quaternion,A.scale),A.updateMatrixWorld(!0),A.projectionMatrix.copy(w.projectionMatrix),A.projectionMatrixInverse.copy(w.projectionMatrixInverse),A.isPerspectiveCamera&&(A.fov=2*tc*Math.atan(1/A.projectionMatrix.elements[5]),A.zoom=1)})(te,B,fe)},this.getCamera=function(){return B},this.getFoveation=function(){if(u!==null||p!==null)return l},this.setFoveation=function(te){l=te,u!==null&&(u.fixedFoveation=te),p!==null&&p.fixedFoveation!==void 0&&(p.fixedFoveation=te)},this.hasDepthSensing=function(){return g.texture!==null},this.getDepthSensingMesh=function(){return g.getMesh(B)};let ge=null,_e=new rp;_e.setAnimationLoop((function(te,ae){if(h=ae.getViewerPose(c||a),m=ae,h!==null){let pe=h.views;p!==null&&(e.setRenderTargetFramebuffer(y,p.framebuffer),e.setRenderTarget(y));let fe=!1;pe.length!==B.cameras.length&&(B.cameras.length=0,fe=!0);for(let A=0;A<pe.length;A++){let w=pe[A],N=null;if(p!==null)N=p.getViewport(w);else{let R=d.getViewSubImage(u,w);N=R.viewport,A===0&&(e.setRenderTargetTextures(y,R.colorTexture,u.ignoreDepthValues?void 0:R.depthStencilTexture),e.setRenderTarget(y))}let U=D[A];U===void 0&&(U=new Ut,U.layers.enable(A),U.viewport=new Ye,D[A]=U),U.matrix.fromArray(w.transform.matrix),U.matrix.decompose(U.position,U.quaternion,U.scale),U.projectionMatrix.fromArray(w.projectionMatrix),U.projectionMatrixInverse.copy(U.projectionMatrix).invert(),U.viewport.set(N.x,N.y,N.width,N.height),A===0&&(B.matrix.copy(U.matrix),B.matrix.decompose(B.position,B.quaternion,B.scale)),fe===!0&&B.cameras.push(U)}let ce=r.enabledFeatures;if(ce&&ce.includes("depth-sensing")){let A=d.getDepthInformation(pe[0]);A&&A.isValid&&A.texture&&g.init(e,A,r.renderState)}}for(let pe=0;pe<x.length;pe++){let fe=_[pe],ce=x[pe];fe!==null&&ce!==void 0&&ce.update(fe,ae,c||a)}ge&&ge(te,ae),ae.detectedPlanes&&i.dispatchEvent({type:"planesdetected",data:ae}),m=null})),this.setAnimationLoop=function(te){ge=te},this.dispose=function(){}}},Ei=new yn,T0=new Ce;function E0(n,e){function t(r,s){r.matrixAutoUpdate===!0&&r.updateMatrix(),s.value.copy(r.matrix)}function i(r,s){r.opacity.value=s.opacity,s.color&&r.diffuse.value.copy(s.color),s.emissive&&r.emissive.value.copy(s.emissive).multiplyScalar(s.emissiveIntensity),s.map&&(r.map.value=s.map,t(s.map,r.mapTransform)),s.alphaMap&&(r.alphaMap.value=s.alphaMap,t(s.alphaMap,r.alphaMapTransform)),s.bumpMap&&(r.bumpMap.value=s.bumpMap,t(s.bumpMap,r.bumpMapTransform),r.bumpScale.value=s.bumpScale,s.side===1&&(r.bumpScale.value*=-1)),s.normalMap&&(r.normalMap.value=s.normalMap,t(s.normalMap,r.normalMapTransform),r.normalScale.value.copy(s.normalScale),s.side===1&&r.normalScale.value.negate()),s.displacementMap&&(r.displacementMap.value=s.displacementMap,t(s.displacementMap,r.displacementMapTransform),r.displacementScale.value=s.displacementScale,r.displacementBias.value=s.displacementBias),s.emissiveMap&&(r.emissiveMap.value=s.emissiveMap,t(s.emissiveMap,r.emissiveMapTransform)),s.specularMap&&(r.specularMap.value=s.specularMap,t(s.specularMap,r.specularMapTransform)),s.alphaTest>0&&(r.alphaTest.value=s.alphaTest);let a=e.get(s),o=a.envMap,l=a.envMapRotation;o&&(r.envMap.value=o,Ei.copy(l),Ei.x*=-1,Ei.y*=-1,Ei.z*=-1,o.isCubeTexture&&o.isRenderTargetTexture===!1&&(Ei.y*=-1,Ei.z*=-1),r.envMapRotation.value.setFromMatrix4(T0.makeRotationFromEuler(Ei)),r.flipEnvMap.value=o.isCubeTexture&&o.isRenderTargetTexture===!1?-1:1,r.reflectivity.value=s.reflectivity,r.ior.value=s.ior,r.refractionRatio.value=s.refractionRatio),s.lightMap&&(r.lightMap.value=s.lightMap,r.lightMapIntensity.value=s.lightMapIntensity,t(s.lightMap,r.lightMapTransform)),s.aoMap&&(r.aoMap.value=s.aoMap,r.aoMapIntensity.value=s.aoMapIntensity,t(s.aoMap,r.aoMapTransform))}return{refreshFogUniforms:function(r,s){s.color.getRGB(r.fogColor.value,ip(n)),s.isFog?(r.fogNear.value=s.near,r.fogFar.value=s.far):s.isFogExp2&&(r.fogDensity.value=s.density)},refreshMaterialUniforms:function(r,s,a,o,l){s.isMeshBasicMaterial||s.isMeshLambertMaterial?i(r,s):s.isMeshToonMaterial?(i(r,s),(function(c,h){h.gradientMap&&(c.gradientMap.value=h.gradientMap)})(r,s)):s.isMeshPhongMaterial?(i(r,s),(function(c,h){c.specular.value.copy(h.specular),c.shininess.value=Math.max(h.shininess,1e-4)})(r,s)):s.isMeshStandardMaterial?(i(r,s),(function(c,h){c.metalness.value=h.metalness,h.metalnessMap&&(c.metalnessMap.value=h.metalnessMap,t(h.metalnessMap,c.metalnessMapTransform)),c.roughness.value=h.roughness,h.roughnessMap&&(c.roughnessMap.value=h.roughnessMap,t(h.roughnessMap,c.roughnessMapTransform)),h.envMap&&(c.envMapIntensity.value=h.envMapIntensity)})(r,s),s.isMeshPhysicalMaterial&&(function(c,h,d){c.ior.value=h.ior,h.sheen>0&&(c.sheenColor.value.copy(h.sheenColor).multiplyScalar(h.sheen),c.sheenRoughness.value=h.sheenRoughness,h.sheenColorMap&&(c.sheenColorMap.value=h.sheenColorMap,t(h.sheenColorMap,c.sheenColorMapTransform)),h.sheenRoughnessMap&&(c.sheenRoughnessMap.value=h.sheenRoughnessMap,t(h.sheenRoughnessMap,c.sheenRoughnessMapTransform))),h.clearcoat>0&&(c.clearcoat.value=h.clearcoat,c.clearcoatRoughness.value=h.clearcoatRoughness,h.clearcoatMap&&(c.clearcoatMap.value=h.clearcoatMap,t(h.clearcoatMap,c.clearcoatMapTransform)),h.clearcoatRoughnessMap&&(c.clearcoatRoughnessMap.value=h.clearcoatRoughnessMap,t(h.clearcoatRoughnessMap,c.clearcoatRoughnessMapTransform)),h.clearcoatNormalMap&&(c.clearcoatNormalMap.value=h.clearcoatNormalMap,t(h.clearcoatNormalMap,c.clearcoatNormalMapTransform),c.clearcoatNormalScale.value.copy(h.clearcoatNormalScale),h.side===1&&c.clearcoatNormalScale.value.negate())),h.dispersion>0&&(c.dispersion.value=h.dispersion),h.iridescence>0&&(c.iridescence.value=h.iridescence,c.iridescenceIOR.value=h.iridescenceIOR,c.iridescenceThicknessMinimum.value=h.iridescenceThicknessRange[0],c.iridescenceThicknessMaximum.value=h.iridescenceThicknessRange[1],h.iridescenceMap&&(c.iridescenceMap.value=h.iridescenceMap,t(h.iridescenceMap,c.iridescenceMapTransform)),h.iridescenceThicknessMap&&(c.iridescenceThicknessMap.value=h.iridescenceThicknessMap,t(h.iridescenceThicknessMap,c.iridescenceThicknessMapTransform))),h.transmission>0&&(c.transmission.value=h.transmission,c.transmissionSamplerMap.value=d.texture,c.transmissionSamplerSize.value.set(d.width,d.height),h.transmissionMap&&(c.transmissionMap.value=h.transmissionMap,t(h.transmissionMap,c.transmissionMapTransform)),c.thickness.value=h.thickness,h.thicknessMap&&(c.thicknessMap.value=h.thicknessMap,t(h.thicknessMap,c.thicknessMapTransform)),c.attenuationDistance.value=h.attenuationDistance,c.attenuationColor.value.copy(h.attenuationColor)),h.anisotropy>0&&(c.anisotropyVector.value.set(h.anisotropy*Math.cos(h.anisotropyRotation),h.anisotropy*Math.sin(h.anisotropyRotation)),h.anisotropyMap&&(c.anisotropyMap.value=h.anisotropyMap,t(h.anisotropyMap,c.anisotropyMapTransform))),c.specularIntensity.value=h.specularIntensity,c.specularColor.value.copy(h.specularColor),h.specularColorMap&&(c.specularColorMap.value=h.specularColorMap,t(h.specularColorMap,c.specularColorMapTransform)),h.specularIntensityMap&&(c.specularIntensityMap.value=h.specularIntensityMap,t(h.specularIntensityMap,c.specularIntensityMapTransform))})(r,s,l)):s.isMeshMatcapMaterial?(i(r,s),(function(c,h){h.matcap&&(c.matcap.value=h.matcap)})(r,s)):s.isMeshDepthMaterial?i(r,s):s.isMeshDistanceMaterial?(i(r,s),(function(c,h){let d=e.get(h).light;c.referencePosition.value.setFromMatrixPosition(d.matrixWorld),c.nearDistance.value=d.shadow.camera.near,c.farDistance.value=d.shadow.camera.far})(r,s)):s.isMeshNormalMaterial?i(r,s):s.isLineBasicMaterial?((function(c,h){c.diffuse.value.copy(h.color),c.opacity.value=h.opacity,h.map&&(c.map.value=h.map,t(h.map,c.mapTransform))})(r,s),s.isLineDashedMaterial&&(function(c,h){c.dashSize.value=h.dashSize,c.totalSize.value=h.dashSize+h.gapSize,c.scale.value=h.scale})(r,s)):s.isPointsMaterial?(function(c,h,d,u){c.diffuse.value.copy(h.color),c.opacity.value=h.opacity,c.size.value=h.size*d,c.scale.value=.5*u,h.map&&(c.map.value=h.map,t(h.map,c.uvTransform)),h.alphaMap&&(c.alphaMap.value=h.alphaMap,t(h.alphaMap,c.alphaMapTransform)),h.alphaTest>0&&(c.alphaTest.value=h.alphaTest)})(r,s,a,o):s.isSpriteMaterial?(function(c,h){c.diffuse.value.copy(h.color),c.opacity.value=h.opacity,c.rotation.value=h.rotation,h.map&&(c.map.value=h.map,t(h.map,c.mapTransform)),h.alphaMap&&(c.alphaMap.value=h.alphaMap,t(h.alphaMap,c.alphaMapTransform)),h.alphaTest>0&&(c.alphaTest.value=h.alphaTest)})(r,s):s.isShadowMaterial?(r.color.value.copy(s.color),r.opacity.value=s.opacity):s.isShaderMaterial&&(s.uniformsNeedUpdate=!1)}}}function w0(n,e,t,i){let r={},s={},a=[],o=n.getParameter(n.MAX_UNIFORM_BUFFER_BINDINGS);function l(d,u,p,m){let g=d.value,f=u+"_"+p;if(m[f]===void 0)return m[f]=typeof g=="number"||typeof g=="boolean"?g:g.clone(),!0;{let v=m[f];if(typeof g=="number"||typeof g=="boolean"){if(v!==g)return m[f]=g,!0}else if(v.equals(g)===!1)return v.copy(g),!0}return!1}function c(d){let u={boundary:0,storage:0};return typeof d=="number"||typeof d=="boolean"?(u.boundary=4,u.storage=4):d.isVector2?(u.boundary=8,u.storage=8):d.isVector3||d.isColor?(u.boundary=16,u.storage=12):d.isVector4?(u.boundary=16,u.storage=16):d.isMatrix3?(u.boundary=48,u.storage=48):d.isMatrix4?(u.boundary=64,u.storage=64):d.isTexture?console.warn("THREE.WebGLRenderer: Texture samplers can not be part of an uniforms group."):console.warn("THREE.WebGLRenderer: Unsupported uniform value type.",d),u}function h(d){let u=d.target;u.removeEventListener("dispose",h);let p=a.indexOf(u.__bindingPointIndex);a.splice(p,1),n.deleteBuffer(r[u.id]),delete r[u.id],delete s[u.id]}return{bind:function(d,u){let p=u.program;i.uniformBlockBinding(d,p)},update:function(d,u){let p=r[d.id];p===void 0&&((function(f){let v=f.uniforms,y=0,x=16;for(let M=0,T=v.length;M<T;M++){let C=Array.isArray(v[M])?v[M]:[v[M]];for(let I=0,D=C.length;I<D;I++){let B=C[I],O=Array.isArray(B.value)?B.value:[B.value];for(let z=0,X=O.length;z<X;z++){let V=c(O[z]),Y=y%x,Z=Y%V.boundary,re=Y+Z;y+=Z,re!==0&&x-re<V.storage&&(y+=x-re),B.__data=new Float32Array(V.storage/Float32Array.BYTES_PER_ELEMENT),B.__offset=y,y+=V.storage}}}let _=y%x;_>0&&(y+=x-_),f.__size=y,f.__cache={}})(d),p=(function(f){let v=(function(){for(let M=0;M<o;M++)if(a.indexOf(M)===-1)return a.push(M),M;return console.error("THREE.WebGLRenderer: Maximum number of simultaneously usable uniforms groups reached."),0})();f.__bindingPointIndex=v;let y=n.createBuffer(),x=f.__size,_=f.usage;return n.bindBuffer(n.UNIFORM_BUFFER,y),n.bufferData(n.UNIFORM_BUFFER,x,_),n.bindBuffer(n.UNIFORM_BUFFER,null),n.bindBufferBase(n.UNIFORM_BUFFER,v,y),y})(d),r[d.id]=p,d.addEventListener("dispose",h));let m=u.program;i.updateUBOMapping(d,m);let g=e.render.frame;s[d.id]!==g&&((function(f){let v=r[f.id],y=f.uniforms,x=f.__cache;n.bindBuffer(n.UNIFORM_BUFFER,v);for(let _=0,M=y.length;_<M;_++){let T=Array.isArray(y[_])?y[_]:[y[_]];for(let C=0,I=T.length;C<I;C++){let D=T[C];if(l(D,_,C,x)===!0){let B=D.__offset,O=Array.isArray(D.value)?D.value:[D.value],z=0;for(let X=0;X<O.length;X++){let V=O[X],Y=c(V);typeof V=="number"||typeof V=="boolean"?(D.__data[0]=V,n.bufferSubData(n.UNIFORM_BUFFER,B+z,D.__data)):V.isMatrix3?(D.__data[0]=V.elements[0],D.__data[1]=V.elements[1],D.__data[2]=V.elements[2],D.__data[3]=0,D.__data[4]=V.elements[3],D.__data[5]=V.elements[4],D.__data[6]=V.elements[5],D.__data[7]=0,D.__data[8]=V.elements[6],D.__data[9]=V.elements[7],D.__data[10]=V.elements[8],D.__data[11]=0):(V.toArray(D.__data,z),z+=Y.storage/Float32Array.BYTES_PER_ELEMENT)}n.bufferSubData(n.UNIFORM_BUFFER,B,D.__data)}}}n.bindBuffer(n.UNIFORM_BUFFER,null)})(d),s[d.id]=g)},dispose:function(){for(let d in r)n.deleteBuffer(r[d]);a=[],r={},s={}}}}var Ba=class{constructor(e={}){let{canvas:t=Om(),context:i=null,depth:r=!0,stencil:s=!1,alpha:a=!1,antialias:o=!1,premultipliedAlpha:l=!0,preserveDrawingBuffer:c=!1,powerPreference:h="default",failIfMajorPerformanceCaveat:d=!1,reverseDepthBuffer:u=!1}=e,p;if(this.isWebGLRenderer=!0,i!==null){if(typeof WebGLRenderingContext<"u"&&i instanceof WebGLRenderingContext)throw new Error("THREE.WebGLRenderer: WebGL 1 is not supported since r163.");p=i.getContextAttributes().alpha}else p=a;let m=new Uint32Array(4),g=new Int32Array(4),f=null,v=null,y=[],x=[];this.domElement=t,this.debug={checkShaderErrors:!0,onShaderError:null},this.autoClear=!0,this.autoClearColor=!0,this.autoClearDepth=!0,this.autoClearStencil=!0,this.sortObjects=!0,this.clippingPlanes=[],this.localClippingEnabled=!1,this._outputColorSpace=qe,this.toneMapping=0,this.toneMappingExposure=1;let _=this,M=!1,T=0,C=0,I=null,D=-1,B=null,O=new Ye,z=new Ye,X=null,V=new Me(0),Y=0,Z=t.width,re=t.height,ie=1,ge=null,_e=null,te=new Ye(0,0,Z,re),ae=new Ye(0,0,Z,re),pe=!1,fe=new br,ce=!1,A=!1,w=new Ce,N=new Ce,U=new b,R=new Ye,L={background:null,fog:null,environment:null,overrideMaterial:null,isScene:!0},S=!1;function P(){return I===null?ie:1}let H,Q,k,K,$,ee,ue,he,ye,Ae,Ve,Fe,xe,je,Qe,lt,me,ke,Je,ki,Es,an,Tn,di,G=i;function Lr(E,W){return t.getContext(E,W)}try{let E={alpha:!0,depth:r,stencil:s,antialias:o,premultipliedAlpha:l,preserveDrawingBuffer:c,powerPreference:h,failIfMajorPerformanceCaveat:d};if("setAttribute"in t&&t.setAttribute("data-engine","three.js r170"),t.addEventListener("webglcontextlost",Ph,!1),t.addEventListener("webglcontextrestored",Ih,!1),t.addEventListener("webglcontextcreationerror",Lh,!1),G===null){let W="webgl2";if(G=Lr(W,E),G===null)throw Lr(W)?new Error("Error creating WebGL context with your selected attributes."):new Error("Error creating WebGL context.")}}catch(E){throw console.error("THREE.WebGLRenderer: "+E.message),E}function Ch(){H=new og(G),H.init(),an=new b0(G,H),Q=new ig(G,H,e,an),k=new _0(G,H),Q.reverseDepthBuffer&&u&&k.buffers.depth.setReversed(!0),K=new hg(G),$=new h0,ee=new M0(G,H,k,$,Q,an,K),ue=new sg(_),he=new ag(_),ye=new Jm(G),Tn=new tg(G,ye),Ae=new lg(G,ye,K,Tn),Ve=new dg(G,Ae,ye,K),Je=new ug(G,Q,ee),lt=new rg($),Fe=new c0(_,ue,he,H,Q,Tn,lt),xe=new E0(_,$),je=new d0,Qe=new v0(H),ke=new eg(_,ue,he,k,Ve,p,l),me=new y0(_,Ve,Q),di=new w0(G,K,Q,k),ki=new ng(G,H,K),Es=new cg(G,H,K),K.programs=Fe.programs,_.capabilities=Q,_.extensions=H,_.properties=$,_.renderLists=je,_.shadowMap=me,_.state=k,_.info=K}Ch();let bt=new vc(_,G);function Ph(E){E.preventDefault(),console.log("THREE.WebGLRenderer: Context Lost."),M=!0}function Ih(){console.log("THREE.WebGLRenderer: Context Restored."),M=!1;let E=K.autoReset,W=me.enabled,q=me.autoUpdate,J=me.needsUpdate,j=me.type;Ch(),K.autoReset=E,me.enabled=W,me.autoUpdate=q,me.needsUpdate=J,me.type=j}function Lh(E){console.error("THREE.WebGLRenderer: A WebGL context could not be created. Reason: ",E.statusMessage)}function Uh(E){let W=E.target;W.removeEventListener("dispose",Uh),(function(q){(function(J){let j=$.get(J).programs;j!==void 0&&(j.forEach((function(se){Fe.releaseProgram(se)})),J.isShaderMaterial&&Fe.releaseShaderCache(J))})(q),$.remove(q)})(W)}function Dh(E,W,q){E.transparent===!0&&E.side===2&&E.forceSinglePass===!1?(E.side=1,E.needsUpdate=!0,As(E,W,q),E.side=0,E.needsUpdate=!0,As(E,W,q),E.side=2):As(E,W,q)}this.xr=bt,this.getContext=function(){return G},this.getContextAttributes=function(){return G.getContextAttributes()},this.forceContextLoss=function(){let E=H.get("WEBGL_lose_context");E&&E.loseContext()},this.forceContextRestore=function(){let E=H.get("WEBGL_lose_context");E&&E.restoreContext()},this.getPixelRatio=function(){return ie},this.setPixelRatio=function(E){E!==void 0&&(ie=E,this.setSize(Z,re,!1))},this.getSize=function(E){return E.set(Z,re)},this.setSize=function(E,W,q=!0){bt.isPresenting?console.warn("THREE.WebGLRenderer: Can't change size while VR device is presenting."):(Z=E,re=W,t.width=Math.floor(E*ie),t.height=Math.floor(W*ie),q===!0&&(t.style.width=E+"px",t.style.height=W+"px"),this.setViewport(0,0,E,W))},this.getDrawingBufferSize=function(E){return E.set(Z*ie,re*ie).floor()},this.setDrawingBufferSize=function(E,W,q){Z=E,re=W,ie=q,t.width=Math.floor(E*q),t.height=Math.floor(W*q),this.setViewport(0,0,E,W)},this.getCurrentViewport=function(E){return E.copy(O)},this.getViewport=function(E){return E.copy(te)},this.setViewport=function(E,W,q,J){E.isVector4?te.set(E.x,E.y,E.z,E.w):te.set(E,W,q,J),k.viewport(O.copy(te).multiplyScalar(ie).round())},this.getScissor=function(E){return E.copy(ae)},this.setScissor=function(E,W,q,J){E.isVector4?ae.set(E.x,E.y,E.z,E.w):ae.set(E,W,q,J),k.scissor(z.copy(ae).multiplyScalar(ie).round())},this.getScissorTest=function(){return pe},this.setScissorTest=function(E){k.setScissorTest(pe=E)},this.setOpaqueSort=function(E){ge=E},this.setTransparentSort=function(E){_e=E},this.getClearColor=function(E){return E.copy(ke.getClearColor())},this.setClearColor=function(){ke.setClearColor.apply(ke,arguments)},this.getClearAlpha=function(){return ke.getClearAlpha()},this.setClearAlpha=function(){ke.setClearAlpha.apply(ke,arguments)},this.clear=function(E=!0,W=!0,q=!0){let J=0;if(E){let j=!1;if(I!==null){let se=I.texture.format;j=se===rh||se===ih||se===nh}if(j){let se=I.texture.type,de=se===li||se===Pi||se===ss||se===yr||se===Qc||se===eh,ve=ke.getClearColor(),Se=ke.getClearAlpha(),Pe=ve.r,Le=ve.g,Te=ve.b;de?(m[0]=Pe,m[1]=Le,m[2]=Te,m[3]=Se,G.clearBufferuiv(G.COLOR,0,m)):(g[0]=Pe,g[1]=Le,g[2]=Te,g[3]=Se,G.clearBufferiv(G.COLOR,0,g))}else J|=G.COLOR_BUFFER_BIT}W&&(J|=G.DEPTH_BUFFER_BIT),q&&(J|=G.STENCIL_BUFFER_BIT,this.state.buffers.stencil.setMask(4294967295)),G.clear(J)},this.clearColor=function(){this.clear(!0,!1,!1)},this.clearDepth=function(){this.clear(!1,!0,!1)},this.clearStencil=function(){this.clear(!1,!1,!0)},this.dispose=function(){t.removeEventListener("webglcontextlost",Ph,!1),t.removeEventListener("webglcontextrestored",Ih,!1),t.removeEventListener("webglcontextcreationerror",Lh,!1),je.dispose(),Qe.dispose(),$.dispose(),ue.dispose(),he.dispose(),Ve.dispose(),Tn.dispose(),di.dispose(),Fe.dispose(),bt.dispose(),bt.removeEventListener("sessionstart",Nh),bt.removeEventListener("sessionend",Oh),pi.stop()},this.renderBufferDirect=function(E,W,q,J,j,se){W===null&&(W=L);let de=j.isMesh&&j.matrixWorld.determinant()<0,ve=(function(Ge,zt,At,Ne,Re){zt.isScene!==!0&&(zt=L),ee.resetTextureUnits();let on=zt.fog,bo=Ne.isMeshStandardMaterial?zt.environment:null,Ur=I===null?_.outputColorSpace:I.isXRRenderTarget===!0?I.texture.colorSpace:Ar,Hi=(Ne.isMeshStandardMaterial?he:ue).get(Ne.envMap||bo),So=Ne.vertexColors===!0&&!!At.attributes.color&&At.attributes.color.itemSize===4,To=!!At.attributes.tangent&&(!!Ne.normalMap||Ne.anisotropy>0),Eo=!!At.morphAttributes.position,Kn=!!At.morphAttributes.normal,Tf=!!At.morphAttributes.color,Gh=0;Ne.toneMapped&&(I!==null&&I.isXRRenderTarget!==!0||(Gh=_.toneMapping));let Vh=At.morphAttributes.position||At.morphAttributes.normal||At.morphAttributes.color,Ef=Vh!==void 0?Vh.length:0,He=$.get(Ne),wf=v.state.lights;if(ce===!0&&(A===!0||Ge!==B)){let Qt=Ge===B&&Ne.id===D;lt.setState(Ne,Ge,Qt)}let ln=!1;Ne.version===He.__version?He.needsLights&&He.lightsStateVersion!==wf.state.version||He.outputColorSpace!==Ur||Re.isBatchedMesh&&He.batching===!1?ln=!0:Re.isBatchedMesh||He.batching!==!0?Re.isBatchedMesh&&He.batchingColor===!0&&Re.colorTexture===null||Re.isBatchedMesh&&He.batchingColor===!1&&Re.colorTexture!==null||Re.isInstancedMesh&&He.instancing===!1?ln=!0:Re.isInstancedMesh||He.instancing!==!0?Re.isSkinnedMesh&&He.skinning===!1?ln=!0:Re.isSkinnedMesh||He.skinning!==!0?Re.isInstancedMesh&&He.instancingColor===!0&&Re.instanceColor===null||Re.isInstancedMesh&&He.instancingColor===!1&&Re.instanceColor!==null||Re.isInstancedMesh&&He.instancingMorph===!0&&Re.morphTexture===null||Re.isInstancedMesh&&He.instancingMorph===!1&&Re.morphTexture!==null||He.envMap!==Hi||Ne.fog===!0&&He.fog!==on?ln=!0:He.numClippingPlanes===void 0||He.numClippingPlanes===lt.numPlanes&&He.numIntersection===lt.numIntersection?(He.vertexAlphas!==So||He.vertexTangents!==To||He.morphTargets!==Eo||He.morphNormals!==Kn||He.morphColors!==Tf||He.toneMapping!==Gh||He.morphTargetsCount!==Ef)&&(ln=!0):ln=!0:ln=!0:ln=!0:ln=!0:(ln=!0,He.__version=Ne.version);let fi=He.currentProgram;ln===!0&&(fi=As(Ne,zt,Re));let Wh=!1,Dr=!1,wo=!1,gt=fi.getUniforms(),Zn=He.uniforms;if(k.useProgram(fi.program)&&(Wh=!0,Dr=!0,wo=!0),Ne.id!==D&&(D=Ne.id,Dr=!0),Wh||B!==Ge){k.buffers.depth.getReversed()?(w.copy(Ge.projectionMatrix),(function(mi){let st=mi.elements;st[2]=.5*st[2]+.5*st[3],st[6]=.5*st[6]+.5*st[7],st[10]=.5*st[10]+.5*st[11],st[14]=.5*st[14]+.5*st[15]})(w),(function(mi){let st=mi.elements;st[11]===-1?(st[10]=-st[10]-1,st[14]=-st[14]):(st[10]=-st[10],st[14]=1-st[14])})(w),gt.setValue(G,"projectionMatrix",w)):gt.setValue(G,"projectionMatrix",Ge.projectionMatrix),gt.setValue(G,"viewMatrix",Ge.matrixWorldInverse);let Qt=gt.map.cameraPosition;Qt!==void 0&&Qt.setValue(G,U.setFromMatrixPosition(Ge.matrixWorld)),Q.logarithmicDepthBuffer&&gt.setValue(G,"logDepthBufFC",2/(Math.log(Ge.far+1)/Math.LN2)),(Ne.isMeshPhongMaterial||Ne.isMeshToonMaterial||Ne.isMeshLambertMaterial||Ne.isMeshBasicMaterial||Ne.isMeshStandardMaterial||Ne.isShaderMaterial)&&gt.setValue(G,"isOrthographic",Ge.isOrthographicCamera===!0),B!==Ge&&(B=Ge,Dr=!0,wo=!0)}if(Re.isSkinnedMesh){gt.setOptional(G,Re,"bindMatrix"),gt.setOptional(G,Re,"bindMatrixInverse");let Qt=Re.skeleton;Qt&&(Qt.boneTexture===null&&Qt.computeBoneTexture(),gt.setValue(G,"boneTexture",Qt.boneTexture,ee))}Re.isBatchedMesh&&(gt.setOptional(G,Re,"batchingTexture"),gt.setValue(G,"batchingTexture",Re._matricesTexture,ee),gt.setOptional(G,Re,"batchingIdTexture"),gt.setValue(G,"batchingIdTexture",Re._indirectTexture,ee),gt.setOptional(G,Re,"batchingColorTexture"),Re._colorsTexture!==null&&gt.setValue(G,"batchingColorTexture",Re._colorsTexture,ee));let Ao=At.morphAttributes;Ao.position===void 0&&Ao.normal===void 0&&Ao.color===void 0||Je.update(Re,At,fi),(Dr||He.receiveShadow!==Re.receiveShadow)&&(He.receiveShadow=Re.receiveShadow,gt.setValue(G,"receiveShadow",Re.receiveShadow)),Ne.isMeshGouraudMaterial&&Ne.envMap!==null&&(Zn.envMap.value=Hi,Zn.flipEnvMap.value=Hi.isCubeTexture&&Hi.isRenderTargetTexture===!1?-1:1),Ne.isMeshStandardMaterial&&Ne.envMap===null&&zt.environment!==null&&(Zn.envMapIntensity.value=zt.environmentIntensity),Dr&&(gt.setValue(G,"toneMappingExposure",_.toneMappingExposure),He.needsLights&&(cn=wo,(En=Zn).ambientLightColor.needsUpdate=cn,En.lightProbe.needsUpdate=cn,En.directionalLights.needsUpdate=cn,En.directionalLightShadows.needsUpdate=cn,En.pointLights.needsUpdate=cn,En.pointLightShadows.needsUpdate=cn,En.spotLights.needsUpdate=cn,En.spotLightShadows.needsUpdate=cn,En.rectAreaLights.needsUpdate=cn,En.hemisphereLights.needsUpdate=cn),on&&Ne.fog===!0&&xe.refreshFogUniforms(Zn,on),xe.refreshMaterialUniforms(Zn,Ne,ie,re,v.state.transmissionRenderTarget[Ge.id]),mr.upload(G,kh(He),Zn,ee));var En,cn;if(Ne.isShaderMaterial&&Ne.uniformsNeedUpdate===!0&&(mr.upload(G,kh(He),Zn,ee),Ne.uniformsNeedUpdate=!1),Ne.isSpriteMaterial&&gt.setValue(G,"center",Re.center),gt.setValue(G,"modelViewMatrix",Re.modelViewMatrix),gt.setValue(G,"normalMatrix",Re.normalMatrix),gt.setValue(G,"modelMatrix",Re.matrixWorld),Ne.isShaderMaterial||Ne.isRawShaderMaterial){let Qt=Ne.uniformsGroups;for(let mi=0,st=Qt.length;mi<st;mi++){let Xh=Qt[mi];di.update(Xh,fi),di.bind(Xh,fi)}}return fi})(E,W,q,J,j);k.setMaterial(J,de);let Se=q.index,Pe=1;if(J.wireframe===!0){if(Se=Ae.getWireframeAttribute(q),Se===void 0)return;Pe=2}let Le=q.drawRange,Te=q.attributes.position,Be=Le.start*Pe,ft=(Le.start+Le.count)*Pe;se!==null&&(Be=Math.max(Be,se.start*Pe),ft=Math.min(ft,(se.start+se.count)*Pe)),Se!==null?(Be=Math.max(Be,0),ft=Math.min(ft,Se.count)):Te!=null&&(Be=Math.max(Be,0),ft=Math.min(ft,Te.count));let et=ft-Be;if(et<0||et===1/0)return;let xt;Tn.setup(j,J,ve,q,Se);let it=ki;if(Se!==null&&(xt=ye.get(Se),it=Es,it.setIndex(xt)),j.isMesh)J.wireframe===!0?(k.setLineWidth(J.wireframeLinewidth*P()),it.setMode(G.LINES)):it.setMode(G.TRIANGLES);else if(j.isLine){let Ge=J.linewidth;Ge===void 0&&(Ge=1),k.setLineWidth(Ge*P()),j.isLineSegments?it.setMode(G.LINES):j.isLineLoop?it.setMode(G.LINE_LOOP):it.setMode(G.LINE_STRIP)}else j.isPoints?it.setMode(G.POINTS):j.isSprite&&it.setMode(G.TRIANGLES);if(j.isBatchedMesh)if(j._multiDrawInstances!==null)it.renderMultiDrawInstances(j._multiDrawStarts,j._multiDrawCounts,j._multiDrawCount,j._multiDrawInstances);else if(H.get("WEBGL_multi_draw"))it.renderMultiDraw(j._multiDrawStarts,j._multiDrawCounts,j._multiDrawCount);else{let Ge=j._multiDrawStarts,zt=j._multiDrawCounts,At=j._multiDrawCount,Ne=Se?ye.get(Se).bytesPerElement:1,Re=$.get(J).currentProgram.getUniforms();for(let on=0;on<At;on++)Re.setValue(G,"_gl_DrawID",on),it.render(Ge[on]/Ne,zt[on])}else if(j.isInstancedMesh)it.renderInstances(Be,et,j.count);else if(q.isInstancedBufferGeometry){let Ge=q._maxInstanceCount!==void 0?q._maxInstanceCount:1/0,zt=Math.min(q.instanceCount,Ge);it.renderInstances(Be,et,zt)}else it.render(Be,et)},this.compile=function(E,W,q=null){q===null&&(q=E),v=Qe.get(q),v.init(W),x.push(v),q.traverseVisible((function(j){j.isLight&&j.layers.test(W.layers)&&(v.pushLight(j),j.castShadow&&v.pushShadow(j))})),E!==q&&E.traverseVisible((function(j){j.isLight&&j.layers.test(W.layers)&&(v.pushLight(j),j.castShadow&&v.pushShadow(j))})),v.setupLights();let J=new Set;return E.traverse((function(j){if(!(j.isMesh||j.isPoints||j.isLine||j.isSprite))return;let se=j.material;if(se)if(Array.isArray(se))for(let de=0;de<se.length;de++){let ve=se[de];Dh(ve,q,j),J.add(ve)}else Dh(se,q,j),J.add(se)})),x.pop(),v=null,J},this.compileAsync=function(E,W,q=null){let J=this.compile(E,W,q);return new Promise((j=>{function se(){J.forEach((function(de){$.get(de).currentProgram.isReady()&&J.delete(de)})),J.size!==0?setTimeout(se,10):j(E)}H.get("KHR_parallel_shader_compile")!==null?se():setTimeout(se,10)}))};let _o=null;function Nh(){pi.stop()}function Oh(){pi.start()}let pi=new rp;function Mo(E,W,q,J){if(E.visible===!1)return;if(E.layers.test(W.layers)){if(E.isGroup)q=E.renderOrder;else if(E.isLOD)E.autoUpdate===!0&&E.update(W);else if(E.isLight)v.pushLight(E),E.castShadow&&v.pushShadow(E);else if(E.isSprite){if(!E.frustumCulled||fe.intersectsSprite(E)){J&&R.setFromMatrixPosition(E.matrixWorld).applyMatrix4(N);let se=Ve.update(E),de=E.material;de.visible&&f.push(E,se,de,q,R.z,null)}}else if((E.isMesh||E.isLine||E.isPoints)&&(!E.frustumCulled||fe.intersectsObject(E))){let se=Ve.update(E),de=E.material;if(J&&(E.boundingSphere!==void 0?(E.boundingSphere===null&&E.computeBoundingSphere(),R.copy(E.boundingSphere.center)):(se.boundingSphere===null&&se.computeBoundingSphere(),R.copy(se.boundingSphere.center)),R.applyMatrix4(E.matrixWorld).applyMatrix4(N)),Array.isArray(de)){let ve=se.groups;for(let Se=0,Pe=ve.length;Se<Pe;Se++){let Le=ve[Se],Te=de[Le.materialIndex];Te&&Te.visible&&f.push(E,se,Te,q,R.z,Le)}}else de.visible&&f.push(E,se,de,q,R.z,null)}}let j=E.children;for(let se=0,de=j.length;se<de;se++)Mo(j[se],W,q,J)}function zh(E,W,q,J){let j=E.opaque,se=E.transmissive,de=E.transparent;v.setupLightsView(q),ce===!0&&lt.setGlobalState(_.clippingPlanes,q),J&&k.viewport(O.copy(J)),j.length>0&&ws(j,W,q),se.length>0&&ws(se,W,q),de.length>0&&ws(de,W,q),k.buffers.depth.setTest(!0),k.buffers.depth.setMask(!0),k.buffers.color.setMask(!0),k.setPolygonOffset(!1)}function Fh(E,W,q,J){if((q.isScene===!0?q.overrideMaterial:null)!==null)return;v.state.transmissionRenderTarget[J.id]===void 0&&(v.state.transmissionRenderTarget[J.id]=new jn(1,1,{generateMipmaps:!0,type:H.has("EXT_color_buffer_half_float")||H.has("EXT_color_buffer_float")?_s:li,minFilter:dr,samples:4,stencilBuffer:s,resolveDepthBuffer:!1,resolveStencilBuffer:!1,colorSpace:Xe.workingColorSpace}));let j=v.state.transmissionRenderTarget[J.id],se=J.viewport||O;j.setSize(se.z,se.w);let de=_.getRenderTarget();_.setRenderTarget(j),_.getClearColor(V),Y=_.getClearAlpha(),Y<1&&_.setClearColor(16777215,.5),_.clear(),S&&ke.render(q);let ve=_.toneMapping;_.toneMapping=0;let Se=J.viewport;if(J.viewport!==void 0&&(J.viewport=void 0),v.setupLightsView(J),ce===!0&&lt.setGlobalState(_.clippingPlanes,J),ws(E,q,J),ee.updateMultisampleRenderTarget(j),ee.updateRenderTargetMipmap(j),H.has("WEBGL_multisampled_render_to_texture")===!1){let Pe=!1;for(let Le=0,Te=W.length;Le<Te;Le++){let Be=W[Le],ft=Be.object,et=Be.geometry,xt=Be.material,it=Be.group;if(xt.side===2&&ft.layers.test(J.layers)){let Ge=xt.side;xt.side=1,xt.needsUpdate=!0,Bh(ft,q,J,et,xt,it),xt.side=Ge,xt.needsUpdate=!0,Pe=!0}}Pe===!0&&(ee.updateMultisampleRenderTarget(j),ee.updateRenderTargetMipmap(j))}_.setRenderTarget(de),_.setClearColor(V,Y),Se!==void 0&&(J.viewport=Se),_.toneMapping=ve}function ws(E,W,q){let J=W.isScene===!0?W.overrideMaterial:null;for(let j=0,se=E.length;j<se;j++){let de=E[j],ve=de.object,Se=de.geometry,Pe=J===null?de.material:J,Le=de.group;ve.layers.test(q.layers)&&Bh(ve,W,q,Se,Pe,Le)}}function Bh(E,W,q,J,j,se){E.onBeforeRender(_,W,q,J,j,se),E.modelViewMatrix.multiplyMatrices(q.matrixWorldInverse,E.matrixWorld),E.normalMatrix.getNormalMatrix(E.modelViewMatrix),j.onBeforeRender(_,W,q,J,E,se),j.transparent===!0&&j.side===2&&j.forceSinglePass===!1?(j.side=1,j.needsUpdate=!0,_.renderBufferDirect(q,W,J,j,E,se),j.side=0,j.needsUpdate=!0,_.renderBufferDirect(q,W,J,j,E,se),j.side=2):_.renderBufferDirect(q,W,J,j,E,se),E.onAfterRender(_,W,q,J,j,se)}function As(E,W,q){W.isScene!==!0&&(W=L);let J=$.get(E),j=v.state.lights,se=v.state.shadowsArray,de=j.state.version,ve=Fe.getParameters(E,j.state,se,W,q),Se=Fe.getProgramCacheKey(ve),Pe=J.programs;J.environment=E.isMeshStandardMaterial?W.environment:null,J.fog=W.fog,J.envMap=(E.isMeshStandardMaterial?he:ue).get(E.envMap||J.environment),J.envMapRotation=J.environment!==null&&E.envMap===null?W.environmentRotation:E.envMapRotation,Pe===void 0&&(E.addEventListener("dispose",Uh),Pe=new Map,J.programs=Pe);let Le=Pe.get(Se);if(Le!==void 0){if(J.currentProgram===Le&&J.lightsStateVersion===de)return Hh(E,ve),Le}else ve.uniforms=Fe.getUniforms(E),E.onBeforeCompile(ve,_),Le=Fe.acquireProgram(ve,Se),Pe.set(Se,Le),J.uniforms=ve.uniforms;let Te=J.uniforms;return(E.isShaderMaterial||E.isRawShaderMaterial)&&E.clipping!==!0||(Te.clippingPlanes=lt.uniform),Hh(E,ve),J.needsLights=(function(Be){return Be.isMeshLambertMaterial||Be.isMeshToonMaterial||Be.isMeshPhongMaterial||Be.isMeshStandardMaterial||Be.isShadowMaterial||Be.isShaderMaterial&&Be.lights===!0})(E),J.lightsStateVersion=de,J.needsLights&&(Te.ambientLightColor.value=j.state.ambient,Te.lightProbe.value=j.state.probe,Te.directionalLights.value=j.state.directional,Te.directionalLightShadows.value=j.state.directionalShadow,Te.spotLights.value=j.state.spot,Te.spotLightShadows.value=j.state.spotShadow,Te.rectAreaLights.value=j.state.rectArea,Te.ltc_1.value=j.state.rectAreaLTC1,Te.ltc_2.value=j.state.rectAreaLTC2,Te.pointLights.value=j.state.point,Te.pointLightShadows.value=j.state.pointShadow,Te.hemisphereLights.value=j.state.hemi,Te.directionalShadowMap.value=j.state.directionalShadowMap,Te.directionalShadowMatrix.value=j.state.directionalShadowMatrix,Te.spotShadowMap.value=j.state.spotShadowMap,Te.spotLightMatrix.value=j.state.spotLightMatrix,Te.spotLightMap.value=j.state.spotLightMap,Te.pointShadowMap.value=j.state.pointShadowMap,Te.pointShadowMatrix.value=j.state.pointShadowMatrix),J.currentProgram=Le,J.uniformsList=null,Le}function kh(E){if(E.uniformsList===null){let W=E.currentProgram.getUniforms();E.uniformsList=mr.seqWithValue(W.seq,E.uniforms)}return E.uniformsList}function Hh(E,W){let q=$.get(E);q.outputColorSpace=W.outputColorSpace,q.batching=W.batching,q.batchingColor=W.batchingColor,q.instancing=W.instancing,q.instancingColor=W.instancingColor,q.instancingMorph=W.instancingMorph,q.skinning=W.skinning,q.morphTargets=W.morphTargets,q.morphNormals=W.morphNormals,q.morphColors=W.morphColors,q.morphTargetsCount=W.morphTargetsCount,q.numClippingPlanes=W.numClippingPlanes,q.numIntersection=W.numClipIntersection,q.vertexAlphas=W.vertexAlphas,q.vertexTangents=W.vertexTangents,q.toneMapping=W.toneMapping}pi.setAnimationLoop((function(E){_o&&_o(E)})),typeof self<"u"&&pi.setContext(self),this.setAnimationLoop=function(E){_o=E,bt.setAnimationLoop(E),E===null?pi.stop():pi.start()},bt.addEventListener("sessionstart",Nh),bt.addEventListener("sessionend",Oh),this.render=function(E,W){if(W!==void 0&&W.isCamera!==!0)return void console.error("THREE.WebGLRenderer.render: camera is not an instance of THREE.Camera.");if(M===!0)return;if(E.matrixWorldAutoUpdate===!0&&E.updateMatrixWorld(),W.parent===null&&W.matrixWorldAutoUpdate===!0&&W.updateMatrixWorld(),bt.enabled===!0&&bt.isPresenting===!0&&(bt.cameraAutoUpdate===!0&&bt.updateCamera(W),W=bt.getCamera()),E.isScene===!0&&E.onBeforeRender(_,E,W,I),v=Qe.get(E,x.length),v.init(W),x.push(v),N.multiplyMatrices(W.projectionMatrix,W.matrixWorldInverse),fe.setFromProjectionMatrix(N),A=this.localClippingEnabled,ce=lt.init(this.clippingPlanes,A),f=je.get(E,y.length),f.init(),y.push(f),bt.enabled===!0&&bt.isPresenting===!0){let se=_.xr.getDepthSensingMesh();se!==null&&Mo(se,W,-1/0,_.sortObjects)}Mo(E,W,0,_.sortObjects),f.finish(),_.sortObjects===!0&&f.sort(ge,_e),S=bt.enabled===!1||bt.isPresenting===!1||bt.hasDepthSensing()===!1,S&&ke.addToRenderList(f,E),this.info.render.frame++,ce===!0&&lt.beginShadows();let q=v.state.shadowsArray;me.render(q,E,W),ce===!0&&lt.endShadows(),this.info.autoReset===!0&&this.info.reset();let J=f.opaque,j=f.transmissive;if(v.setupLights(),W.isArrayCamera){let se=W.cameras;if(j.length>0)for(let de=0,ve=se.length;de<ve;de++)Fh(J,j,E,se[de]);S&&ke.render(E);for(let de=0,ve=se.length;de<ve;de++){let Se=se[de];zh(f,E,Se,Se.viewport)}}else j.length>0&&Fh(J,j,E,W),S&&ke.render(E),zh(f,E,W);I!==null&&(ee.updateMultisampleRenderTarget(I),ee.updateRenderTargetMipmap(I)),E.isScene===!0&&E.onAfterRender(_,E,W),Tn.resetDefaultState(),D=-1,B=null,x.pop(),x.length>0?(v=x[x.length-1],ce===!0&&lt.setGlobalState(_.clippingPlanes,v.state.camera)):v=null,y.pop(),f=y.length>0?y[y.length-1]:null},this.getActiveCubeFace=function(){return T},this.getActiveMipmapLevel=function(){return C},this.getRenderTarget=function(){return I},this.setRenderTargetTextures=function(E,W,q){$.get(E.texture).__webglTexture=W,$.get(E.depthTexture).__webglTexture=q;let J=$.get(E);J.__hasExternalTextures=!0,J.__autoAllocateDepthBuffer=q===void 0,J.__autoAllocateDepthBuffer||H.has("WEBGL_multisampled_render_to_texture")===!0&&(console.warn("THREE.WebGLRenderer: Render-to-texture extension was disabled because an external texture was provided"),J.__useRenderToTexture=!1)},this.setRenderTargetFramebuffer=function(E,W){let q=$.get(E);q.__webglFramebuffer=W,q.__useDefaultFramebuffer=W===void 0},this.setRenderTarget=function(E,W=0,q=0){I=E,T=W,C=q;let J=!0,j=null,se=!1,de=!1;if(E){let ve=$.get(E);if(ve.__useDefaultFramebuffer!==void 0)k.bindFramebuffer(G.FRAMEBUFFER,null),J=!1;else if(ve.__webglFramebuffer===void 0)ee.setupRenderTarget(E);else if(ve.__hasExternalTextures)ee.rebindTextures(E,$.get(E.texture).__webglTexture,$.get(E.depthTexture).__webglTexture);else if(E.depthBuffer){let Le=E.depthTexture;if(ve.__boundDepthTexture!==Le){if(Le!==null&&$.has(Le)&&(E.width!==Le.image.width||E.height!==Le.image.height))throw new Error("WebGLRenderTarget: Attached DepthTexture is initialized to the incorrect size.");ee.setupDepthRenderbuffer(E)}}let Se=E.texture;(Se.isData3DTexture||Se.isDataArrayTexture||Se.isCompressedArrayTexture)&&(de=!0);let Pe=$.get(E).__webglFramebuffer;E.isWebGLCubeRenderTarget?(j=Array.isArray(Pe[W])?Pe[W][q]:Pe[W],se=!0):j=E.samples>0&&ee.useMultisampledRTT(E)===!1?$.get(E).__webglMultisampledFramebuffer:Array.isArray(Pe)?Pe[q]:Pe,O.copy(E.viewport),z.copy(E.scissor),X=E.scissorTest}else O.copy(te).multiplyScalar(ie).floor(),z.copy(ae).multiplyScalar(ie).floor(),X=pe;if(k.bindFramebuffer(G.FRAMEBUFFER,j)&&J&&k.drawBuffers(E,j),k.viewport(O),k.scissor(z),k.setScissorTest(X),se){let ve=$.get(E.texture);G.framebufferTexture2D(G.FRAMEBUFFER,G.COLOR_ATTACHMENT0,G.TEXTURE_CUBE_MAP_POSITIVE_X+W,ve.__webglTexture,q)}else if(de){let ve=$.get(E.texture),Se=W||0;G.framebufferTextureLayer(G.FRAMEBUFFER,G.COLOR_ATTACHMENT0,ve.__webglTexture,q||0,Se)}D=-1},this.readRenderTargetPixels=function(E,W,q,J,j,se,de){if(!E||!E.isWebGLRenderTarget)return void console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");let ve=$.get(E).__webglFramebuffer;if(E.isWebGLCubeRenderTarget&&de!==void 0&&(ve=ve[de]),ve){k.bindFramebuffer(G.FRAMEBUFFER,ve);try{let Se=E.texture,Pe=Se.format,Le=Se.type;if(!Q.textureFormatReadable(Pe))return void console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in RGBA or implementation defined format.");if(!Q.textureTypeReadable(Le))return void console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in UnsignedByteType or implementation defined type.");W>=0&&W<=E.width-J&&q>=0&&q<=E.height-j&&G.readPixels(W,q,J,j,an.convert(Pe),an.convert(Le),se)}finally{let Se=I!==null?$.get(I).__webglFramebuffer:null;k.bindFramebuffer(G.FRAMEBUFFER,Se)}}},this.readRenderTargetPixelsAsync=async function(E,W,q,J,j,se,de){if(!E||!E.isWebGLRenderTarget)throw new Error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");let ve=$.get(E).__webglFramebuffer;if(E.isWebGLCubeRenderTarget&&de!==void 0&&(ve=ve[de]),ve){let Se=E.texture,Pe=Se.format,Le=Se.type;if(!Q.textureFormatReadable(Pe))throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in RGBA or implementation defined format.");if(!Q.textureTypeReadable(Le))throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in UnsignedByteType or implementation defined type.");if(W>=0&&W<=E.width-J&&q>=0&&q<=E.height-j){k.bindFramebuffer(G.FRAMEBUFFER,ve);let Te=G.createBuffer();G.bindBuffer(G.PIXEL_PACK_BUFFER,Te),G.bufferData(G.PIXEL_PACK_BUFFER,se.byteLength,G.STREAM_READ),G.readPixels(W,q,J,j,an.convert(Pe),an.convert(Le),0);let Be=I!==null?$.get(I).__webglFramebuffer:null;k.bindFramebuffer(G.FRAMEBUFFER,Be);let ft=G.fenceSync(G.SYNC_GPU_COMMANDS_COMPLETE,0);return G.flush(),await(function(et,xt,it){return new Promise((function(Ge,zt){setTimeout((function At(){switch(et.clientWaitSync(xt,et.SYNC_FLUSH_COMMANDS_BIT,0)){case et.WAIT_FAILED:zt();break;case et.TIMEOUT_EXPIRED:setTimeout(At,it);break;default:Ge()}}),it)}))})(G,ft,4),G.bindBuffer(G.PIXEL_PACK_BUFFER,Te),G.getBufferSubData(G.PIXEL_PACK_BUFFER,0,se),G.deleteBuffer(Te),G.deleteSync(ft),se}throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: requested read bounds are out of range.")}},this.copyFramebufferToTexture=function(E,W=null,q=0){E.isTexture!==!0&&(es("WebGLRenderer: copyFramebufferToTexture function signature has changed."),W=arguments[0]||null,E=arguments[1]);let J=Math.pow(2,-q),j=Math.floor(E.image.width*J),se=Math.floor(E.image.height*J),de=W!==null?W.x:0,ve=W!==null?W.y:0;ee.setTexture2D(E,0),G.copyTexSubImage2D(G.TEXTURE_2D,q,0,0,de,ve,j,se),k.unbindTexture()},this.copyTextureToTexture=function(E,W,q=null,J=null,j=0){let se,de,ve,Se,Pe,Le,Te,Be,ft;E.isTexture!==!0&&(es("WebGLRenderer: copyTextureToTexture function signature has changed."),J=arguments[0]||null,E=arguments[1],W=arguments[2],j=arguments[3]||0,q=null);let et=E.isCompressedTexture?E.mipmaps[j]:E.image;q!==null?(se=q.max.x-q.min.x,de=q.max.y-q.min.y,ve=q.isBox3?q.max.z-q.min.z:1,Se=q.min.x,Pe=q.min.y,Le=q.isBox3?q.min.z:0):(se=et.width,de=et.height,ve=et.depth||1,Se=0,Pe=0,Le=0),J!==null?(Te=J.x,Be=J.y,ft=J.z):(Te=0,Be=0,ft=0);let xt=an.convert(W.format),it=an.convert(W.type),Ge;W.isData3DTexture?(ee.setTexture3D(W,0),Ge=G.TEXTURE_3D):W.isDataArrayTexture||W.isCompressedArrayTexture?(ee.setTexture2DArray(W,0),Ge=G.TEXTURE_2D_ARRAY):(ee.setTexture2D(W,0),Ge=G.TEXTURE_2D),G.pixelStorei(G.UNPACK_FLIP_Y_WEBGL,W.flipY),G.pixelStorei(G.UNPACK_PREMULTIPLY_ALPHA_WEBGL,W.premultiplyAlpha),G.pixelStorei(G.UNPACK_ALIGNMENT,W.unpackAlignment);let zt=G.getParameter(G.UNPACK_ROW_LENGTH),At=G.getParameter(G.UNPACK_IMAGE_HEIGHT),Ne=G.getParameter(G.UNPACK_SKIP_PIXELS),Re=G.getParameter(G.UNPACK_SKIP_ROWS),on=G.getParameter(G.UNPACK_SKIP_IMAGES);G.pixelStorei(G.UNPACK_ROW_LENGTH,et.width),G.pixelStorei(G.UNPACK_IMAGE_HEIGHT,et.height),G.pixelStorei(G.UNPACK_SKIP_PIXELS,Se),G.pixelStorei(G.UNPACK_SKIP_ROWS,Pe),G.pixelStorei(G.UNPACK_SKIP_IMAGES,Le);let bo=E.isDataArrayTexture||E.isData3DTexture,Ur=W.isDataArrayTexture||W.isData3DTexture;if(E.isRenderTargetTexture||E.isDepthTexture){let Hi=$.get(E),So=$.get(W),To=$.get(Hi.__renderTarget),Eo=$.get(So.__renderTarget);k.bindFramebuffer(G.READ_FRAMEBUFFER,To.__webglFramebuffer),k.bindFramebuffer(G.DRAW_FRAMEBUFFER,Eo.__webglFramebuffer);for(let Kn=0;Kn<ve;Kn++)bo&&G.framebufferTextureLayer(G.READ_FRAMEBUFFER,G.COLOR_ATTACHMENT0,$.get(E).__webglTexture,j,Le+Kn),E.isDepthTexture?(Ur&&G.framebufferTextureLayer(G.DRAW_FRAMEBUFFER,G.COLOR_ATTACHMENT0,$.get(W).__webglTexture,j,ft+Kn),G.blitFramebuffer(Se,Pe,se,de,Te,Be,se,de,G.DEPTH_BUFFER_BIT,G.NEAREST)):Ur?G.copyTexSubImage3D(Ge,j,Te,Be,ft+Kn,Se,Pe,se,de):G.copyTexSubImage2D(Ge,j,Te,Be,ft+Kn,Se,Pe,se,de);k.bindFramebuffer(G.READ_FRAMEBUFFER,null),k.bindFramebuffer(G.DRAW_FRAMEBUFFER,null)}else Ur?E.isDataTexture||E.isData3DTexture?G.texSubImage3D(Ge,j,Te,Be,ft,se,de,ve,xt,it,et.data):W.isCompressedArrayTexture?G.compressedTexSubImage3D(Ge,j,Te,Be,ft,se,de,ve,xt,et.data):G.texSubImage3D(Ge,j,Te,Be,ft,se,de,ve,xt,it,et):E.isDataTexture?G.texSubImage2D(G.TEXTURE_2D,j,Te,Be,se,de,xt,it,et.data):E.isCompressedTexture?G.compressedTexSubImage2D(G.TEXTURE_2D,j,Te,Be,et.width,et.height,xt,et.data):G.texSubImage2D(G.TEXTURE_2D,j,Te,Be,se,de,xt,it,et);G.pixelStorei(G.UNPACK_ROW_LENGTH,zt),G.pixelStorei(G.UNPACK_IMAGE_HEIGHT,At),G.pixelStorei(G.UNPACK_SKIP_PIXELS,Ne),G.pixelStorei(G.UNPACK_SKIP_ROWS,Re),G.pixelStorei(G.UNPACK_SKIP_IMAGES,on),j===0&&W.generateMipmaps&&G.generateMipmap(Ge),k.unbindTexture()},this.copyTextureToTexture3D=function(E,W,q=null,J=null,j=0){return E.isTexture!==!0&&(es("WebGLRenderer: copyTextureToTexture3D function signature has changed."),q=arguments[0]||null,J=arguments[1]||null,E=arguments[2],W=arguments[3],j=arguments[4]||0),es('WebGLRenderer: copyTextureToTexture3D function has been deprecated. Use "copyTextureToTexture" instead.'),this.copyTextureToTexture(E,W,q,J,j)},this.initRenderTarget=function(E){$.get(E).__webglFramebuffer===void 0&&ee.setupRenderTarget(E)},this.initTexture=function(E){E.isCubeTexture?ee.setTextureCube(E,0):E.isData3DTexture?ee.setTexture3D(E,0):E.isDataArrayTexture||E.isCompressedArrayTexture?ee.setTexture2DArray(E,0):ee.setTexture2D(E,0),k.unbindTexture()},this.resetState=function(){T=0,C=0,I=null,k.reset(),Tn.reset()},typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}get coordinateSystem(){return _r}get outputColorSpace(){return this._outputColorSpace}set outputColorSpace(e){this._outputColorSpace=e;let t=this.getContext();t.drawingBufferColorspace=Xe._getDrawingBufferColorSpace(e),t.unpackColorSpace=Xe._getUnpackColorSpace()}};var ka=class n{constructor(e,t=1,i=1e3){this.isFog=!0,this.name="",this.color=new Me(e),this.near=t,this.far=i}clone(){return new n(this.color,this.near,this.far)}toJSON(){return{type:"Fog",name:this.name,color:this.color.getHex(),near:this.near,far:this.far}}},Ha=class extends Pt{constructor(){super(),this.isScene=!0,this.type="Scene",this.background=null,this.environment=null,this.fog=null,this.backgroundBlurriness=0,this.backgroundIntensity=1,this.backgroundRotation=new yn,this.environmentIntensity=1,this.environmentRotation=new yn,this.overrideMaterial=null,typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}copy(e,t){return super.copy(e,t),e.background!==null&&(this.background=e.background.clone()),e.environment!==null&&(this.environment=e.environment.clone()),e.fog!==null&&(this.fog=e.fog.clone()),this.backgroundBlurriness=e.backgroundBlurriness,this.backgroundIntensity=e.backgroundIntensity,this.backgroundRotation.copy(e.backgroundRotation),this.environmentIntensity=e.environmentIntensity,this.environmentRotation.copy(e.environmentRotation),e.overrideMaterial!==null&&(this.overrideMaterial=e.overrideMaterial.clone()),this.matrixAutoUpdate=e.matrixAutoUpdate,this}toJSON(e){let t=super.toJSON(e);return this.fog!==null&&(t.object.fog=this.fog.toJSON()),this.backgroundBlurriness>0&&(t.object.backgroundBlurriness=this.backgroundBlurriness),this.backgroundIntensity!==1&&(t.object.backgroundIntensity=this.backgroundIntensity),t.object.backgroundRotation=this.backgroundRotation.toArray(),this.environmentIntensity!==1&&(t.object.environmentIntensity=this.environmentIntensity),t.object.environmentRotation=this.environmentRotation.toArray(),t}},yc=class{constructor(e,t){this.isInterleavedBuffer=!0,this.array=e,this.stride=t,this.count=e!==void 0?e.length/t:0,this.usage=ec,this.updateRanges=[],this.version=0,this.uuid=Vn()}onUploadCallback(){}set needsUpdate(e){e===!0&&this.version++}setUsage(e){return this.usage=e,this}addUpdateRange(e,t){this.updateRanges.push({start:e,count:t})}clearUpdateRanges(){this.updateRanges.length=0}copy(e){return this.array=new e.array.constructor(e.array),this.count=e.count,this.stride=e.stride,this.usage=e.usage,this}copyAt(e,t,i){e*=this.stride,i*=t.stride;for(let r=0,s=this.stride;r<s;r++)this.array[e+r]=t.array[i+r];return this}set(e,t=0){return this.array.set(e,t),this}clone(e){e.arrayBuffers===void 0&&(e.arrayBuffers={}),this.array.buffer._uuid===void 0&&(this.array.buffer._uuid=Vn()),e.arrayBuffers[this.array.buffer._uuid]===void 0&&(e.arrayBuffers[this.array.buffer._uuid]=this.array.slice(0).buffer);let t=new this.array.constructor(e.arrayBuffers[this.array.buffer._uuid]),i=new this.constructor(t,this.stride);return i.setUsage(this.usage),i}onUpload(e){return this.onUploadCallback=e,this}toJSON(e){return e.arrayBuffers===void 0&&(e.arrayBuffers={}),this.array.buffer._uuid===void 0&&(this.array.buffer._uuid=Vn()),e.arrayBuffers[this.array.buffer._uuid]===void 0&&(e.arrayBuffers[this.array.buffer._uuid]=Array.from(new Uint32Array(this.array.buffer))),{uuid:this.uuid,buffer:this.array.buffer._uuid,type:this.array.constructor.name,stride:this.stride}}},Bt=new b,Ga=class n{constructor(e,t,i,r=!1){this.isInterleavedBufferAttribute=!0,this.name="",this.data=e,this.itemSize=t,this.offset=i,this.normalized=r}get count(){return this.data.count}get array(){return this.data.array}set needsUpdate(e){this.data.needsUpdate=e}applyMatrix4(e){for(let t=0,i=this.data.count;t<i;t++)Bt.fromBufferAttribute(this,t),Bt.applyMatrix4(e),this.setXYZ(t,Bt.x,Bt.y,Bt.z);return this}applyNormalMatrix(e){for(let t=0,i=this.count;t<i;t++)Bt.fromBufferAttribute(this,t),Bt.applyNormalMatrix(e),this.setXYZ(t,Bt.x,Bt.y,Bt.z);return this}transformDirection(e){for(let t=0,i=this.count;t<i;t++)Bt.fromBufferAttribute(this,t),Bt.transformDirection(e),this.setXYZ(t,Bt.x,Bt.y,Bt.z);return this}getComponent(e,t){let i=this.array[e*this.data.stride+this.offset+t];return this.normalized&&(i=An(i,this.array)),i}setComponent(e,t,i){return this.normalized&&(i=Ze(i,this.array)),this.data.array[e*this.data.stride+this.offset+t]=i,this}setX(e,t){return this.normalized&&(t=Ze(t,this.array)),this.data.array[e*this.data.stride+this.offset]=t,this}setY(e,t){return this.normalized&&(t=Ze(t,this.array)),this.data.array[e*this.data.stride+this.offset+1]=t,this}setZ(e,t){return this.normalized&&(t=Ze(t,this.array)),this.data.array[e*this.data.stride+this.offset+2]=t,this}setW(e,t){return this.normalized&&(t=Ze(t,this.array)),this.data.array[e*this.data.stride+this.offset+3]=t,this}getX(e){let t=this.data.array[e*this.data.stride+this.offset];return this.normalized&&(t=An(t,this.array)),t}getY(e){let t=this.data.array[e*this.data.stride+this.offset+1];return this.normalized&&(t=An(t,this.array)),t}getZ(e){let t=this.data.array[e*this.data.stride+this.offset+2];return this.normalized&&(t=An(t,this.array)),t}getW(e){let t=this.data.array[e*this.data.stride+this.offset+3];return this.normalized&&(t=An(t,this.array)),t}setXY(e,t,i){return e=e*this.data.stride+this.offset,this.normalized&&(t=Ze(t,this.array),i=Ze(i,this.array)),this.data.array[e+0]=t,this.data.array[e+1]=i,this}setXYZ(e,t,i,r){return e=e*this.data.stride+this.offset,this.normalized&&(t=Ze(t,this.array),i=Ze(i,this.array),r=Ze(r,this.array)),this.data.array[e+0]=t,this.data.array[e+1]=i,this.data.array[e+2]=r,this}setXYZW(e,t,i,r,s){return e=e*this.data.stride+this.offset,this.normalized&&(t=Ze(t,this.array),i=Ze(i,this.array),r=Ze(r,this.array),s=Ze(s,this.array)),this.data.array[e+0]=t,this.data.array[e+1]=i,this.data.array[e+2]=r,this.data.array[e+3]=s,this}clone(e){if(e===void 0){console.log("THREE.InterleavedBufferAttribute.clone(): Cloning an interleaved buffer attribute will de-interleave buffer data.");let t=[];for(let i=0;i<this.count;i++){let r=i*this.data.stride+this.offset;for(let s=0;s<this.itemSize;s++)t.push(this.data.array[r+s])}return new $e(new this.array.constructor(t),this.itemSize,this.normalized)}return e.interleavedBuffers===void 0&&(e.interleavedBuffers={}),e.interleavedBuffers[this.data.uuid]===void 0&&(e.interleavedBuffers[this.data.uuid]=this.data.clone(e)),new n(e.interleavedBuffers[this.data.uuid],this.itemSize,this.offset,this.normalized)}toJSON(e){if(e===void 0){console.log("THREE.InterleavedBufferAttribute.toJSON(): Serializing an interleaved buffer attribute will de-interleave buffer data.");let t=[];for(let i=0;i<this.count;i++){let r=i*this.data.stride+this.offset;for(let s=0;s<this.itemSize;s++)t.push(this.data.array[r+s])}return{itemSize:this.itemSize,type:this.array.constructor.name,array:t,normalized:this.normalized}}return e.interleavedBuffers===void 0&&(e.interleavedBuffers={}),e.interleavedBuffers[this.data.uuid]===void 0&&(e.interleavedBuffers[this.data.uuid]=this.data.toJSON(e)),{isInterleavedBufferAttribute:!0,itemSize:this.itemSize,data:this.data.uuid,offset:this.offset,normalized:this.normalized}}},Li=class extends Pn{static get type(){return"SpriteMaterial"}constructor(e){super(),this.isSpriteMaterial=!0,this.color=new Me(16777215),this.map=null,this.alphaMap=null,this.rotation=0,this.sizeAttenuation=!0,this.transparent=!0,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.alphaMap=e.alphaMap,this.rotation=e.rotation,this.sizeAttenuation=e.sizeAttenuation,this.fog=e.fog,this}},ar,Yr=new b,or=new b,lr=new b,cr=new ne,$r=new ne,cp=new Ce,ca=new b,Kr=new b,ha=new b,Ed=new ne,fl=new ne,wd=new ne,Sr=class extends Pt{constructor(e=new Li){if(super(),this.isSprite=!0,this.type="Sprite",ar===void 0){ar=new We;let t=new Float32Array([-.5,-.5,0,0,0,.5,-.5,0,1,0,.5,.5,0,1,1,-.5,.5,0,0,1]),i=new yc(t,5);ar.setIndex([0,1,2,0,2,3]),ar.setAttribute("position",new Ga(i,3,0,!1)),ar.setAttribute("uv",new Ga(i,2,3,!1))}this.geometry=ar,this.material=e,this.center=new ne(.5,.5)}raycast(e,t){e.camera===null&&console.error('THREE.Sprite: "Raycaster.camera" needs to be set in order to raycast against sprites.'),or.setFromMatrixScale(this.matrixWorld),cp.copy(e.camera.matrixWorld),this.modelViewMatrix.multiplyMatrices(e.camera.matrixWorldInverse,this.matrixWorld),lr.setFromMatrixPosition(this.modelViewMatrix),e.camera.isPerspectiveCamera&&this.material.sizeAttenuation===!1&&or.multiplyScalar(-lr.z);let i=this.material.rotation,r,s;i!==0&&(s=Math.cos(i),r=Math.sin(i));let a=this.center;ua(ca.set(-.5,-.5,0),lr,a,or,r,s),ua(Kr.set(.5,-.5,0),lr,a,or,r,s),ua(ha.set(.5,.5,0),lr,a,or,r,s),Ed.set(0,0),fl.set(1,0),wd.set(1,1);let o=e.ray.intersectTriangle(ca,Kr,ha,!1,Yr);if(o===null&&(ua(Kr.set(-.5,.5,0),lr,a,or,r,s),fl.set(0,1),o=e.ray.intersectTriangle(ca,ha,Kr,!1,Yr),o===null))return;let l=e.ray.origin.distanceTo(Yr);l<e.near||l>e.far||t.push({distance:l,point:Yr.clone(),uv:Hn.getInterpolation(Yr,ca,Kr,ha,Ed,fl,wd,new ne),face:null,object:this})}copy(e,t){return super.copy(e,t),e.center!==void 0&&this.center.copy(e.center),this.material=e.material,this}};function ua(n,e,t,i,r,s){cr.subVectors(n,t).addScalar(.5).multiply(i),r!==void 0?($r.x=s*cr.x-r*cr.y,$r.y=r*cr.x+s*cr.y):$r.copy(cr),n.copy(e),n.x+=$r.x,n.y+=$r.y,n.applyMatrix4(cp)}var jx=new b,qx=new b;var Yx=new b,$x=new Ye,Kx=new Ye,Zx=new b,Jx=new Ce,Qx=new b,e_=new vn,t_=new Ce,n_=new Ii;var xc=class extends Gt{constructor(e=null,t=1,i=1,r,s,a,o,l,c=1003,h=1003,d,u){super(null,a,o,l,c,h,r,s,d,u),this.isDataTexture=!0,this.image={data:e,width:t,height:i},this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}},i_=new Ce,r_=new Ce;var Tr=class extends $e{constructor(e,t,i,r=1){super(e,t,i),this.isInstancedBufferAttribute=!0,this.meshPerAttribute=r}copy(e){return super.copy(e),this.meshPerAttribute=e.meshPerAttribute,this}toJSON(){let e=super.toJSON();return e.meshPerAttribute=this.meshPerAttribute,e.isInstancedBufferAttribute=!0,e}},hr=new Ce,Ad=new Ce,da=[],Rd=new gn,A0=new Ce,Zr=new oe,Jr=new vn,cs=class extends oe{constructor(e,t,i){super(e,t),this.isInstancedMesh=!0,this.instanceMatrix=new Tr(new Float32Array(16*i),16),this.instanceColor=null,this.morphTexture=null,this.count=i,this.boundingBox=null,this.boundingSphere=null;for(let r=0;r<i;r++)this.setMatrixAt(r,A0)}computeBoundingBox(){let e=this.geometry,t=this.count;this.boundingBox===null&&(this.boundingBox=new gn),e.boundingBox===null&&e.computeBoundingBox(),this.boundingBox.makeEmpty();for(let i=0;i<t;i++)this.getMatrixAt(i,hr),Rd.copy(e.boundingBox).applyMatrix4(hr),this.boundingBox.union(Rd)}computeBoundingSphere(){let e=this.geometry,t=this.count;this.boundingSphere===null&&(this.boundingSphere=new vn),e.boundingSphere===null&&e.computeBoundingSphere(),this.boundingSphere.makeEmpty();for(let i=0;i<t;i++)this.getMatrixAt(i,hr),Jr.copy(e.boundingSphere).applyMatrix4(hr),this.boundingSphere.union(Jr)}copy(e,t){return super.copy(e,t),this.instanceMatrix.copy(e.instanceMatrix),e.morphTexture!==null&&(this.morphTexture=e.morphTexture.clone()),e.instanceColor!==null&&(this.instanceColor=e.instanceColor.clone()),this.count=e.count,e.boundingBox!==null&&(this.boundingBox=e.boundingBox.clone()),e.boundingSphere!==null&&(this.boundingSphere=e.boundingSphere.clone()),this}getColorAt(e,t){t.fromArray(this.instanceColor.array,3*e)}getMatrixAt(e,t){t.fromArray(this.instanceMatrix.array,16*e)}getMorphAt(e,t){let i=t.morphTargetInfluences,r=this.morphTexture.source.data.data,s=e*(i.length+1)+1;for(let a=0;a<i.length;a++)i[a]=r[s+a]}raycast(e,t){let i=this.matrixWorld,r=this.count;if(Zr.geometry=this.geometry,Zr.material=this.material,Zr.material!==void 0&&(this.boundingSphere===null&&this.computeBoundingSphere(),Jr.copy(this.boundingSphere),Jr.applyMatrix4(i),e.ray.intersectsSphere(Jr)!==!1))for(let s=0;s<r;s++){this.getMatrixAt(s,hr),Ad.multiplyMatrices(i,hr),Zr.matrixWorld=Ad,Zr.raycast(e,da);for(let a=0,o=da.length;a<o;a++){let l=da[a];l.instanceId=s,l.object=this,t.push(l)}da.length=0}}setColorAt(e,t){this.instanceColor===null&&(this.instanceColor=new Tr(new Float32Array(3*this.instanceMatrix.count).fill(1),3)),t.toArray(this.instanceColor.array,3*e)}setMatrixAt(e,t){t.toArray(this.instanceMatrix.array,16*e)}setMorphAt(e,t){let i=t.morphTargetInfluences,r=i.length+1;this.morphTexture===null&&(this.morphTexture=new xc(new Float32Array(r*this.count),r,this.count,th,Rn));let s=this.morphTexture.source.data.data,a=0;for(let c=0;c<i.length;c++)a+=i[c];let o=this.geometry.morphTargetsRelative?1:1-a,l=r*e;s[l]=o,s.set(i,l+1)}updateMorphTargets(){}dispose(){return this.dispatchEvent({type:"dispose"}),this.morphTexture!==null&&(this.morphTexture.dispose(),this.morphTexture=null),this}};var _c=class{constructor(){this.index=0,this.pool=[],this.list=[]}push(e,t,i,r){let s=this.pool,a=this.list;this.index>=s.length&&s.push({start:-1,count:-1,z:-1,index:-1});let o=s[this.index];a.push(o),this.index++,o.start=e,o.count=t,o.z=i,o.index=r}reset(){this.list.length=0,this.index=0}},s_=new Ce,a_=new Me(1,1,1),o_=new br,l_=new gn,c_=new vn,h_=new b,u_=new b,d_=new b,p_=new _c,f_=new oe;var m_=new b,g_=new b,v_=new Ce,y_=new Ii,x_=new vn,__=new b,M_=new b;var b_=new b,S_=new b;var hs=class extends Pn{static get type(){return"PointsMaterial"}constructor(e){super(),this.isPointsMaterial=!0,this.color=new Me(16777215),this.map=null,this.alphaMap=null,this.size=1,this.sizeAttenuation=!0,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.alphaMap=e.alphaMap,this.size=e.size,this.sizeAttenuation=e.sizeAttenuation,this.fog=e.fog,this}},Cd=new Ce,Mc=new Ii,pa=new vn,fa=new b,Er=class extends Pt{constructor(e=new We,t=new hs){super(),this.isPoints=!0,this.type="Points",this.geometry=e,this.material=t,this.updateMorphTargets()}copy(e,t){return super.copy(e,t),this.material=Array.isArray(e.material)?e.material.slice():e.material,this.geometry=e.geometry,this}raycast(e,t){let i=this.geometry,r=this.matrixWorld,s=e.params.Points.threshold,a=i.drawRange;if(i.boundingSphere===null&&i.computeBoundingSphere(),pa.copy(i.boundingSphere),pa.applyMatrix4(r),pa.radius+=s,e.ray.intersectsSphere(pa)===!1)return;Cd.copy(r).invert(),Mc.copy(e.ray).applyMatrix4(Cd);let o=s/((this.scale.x+this.scale.y+this.scale.z)/3),l=o*o,c=i.index,h=i.attributes.position;if(c!==null)for(let d=Math.max(0,a.start),u=Math.min(c.count,a.start+a.count);d<u;d++){let p=c.getX(d);fa.fromBufferAttribute(h,p),Pd(fa,p,l,r,e,t,this)}else for(let d=Math.max(0,a.start),u=Math.min(h.count,a.start+a.count);d<u;d++)fa.fromBufferAttribute(h,d),Pd(fa,d,l,r,e,t,this)}updateMorphTargets(){let e=this.geometry.morphAttributes,t=Object.keys(e);if(t.length>0){let i=e[t[0]];if(i!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let r=0,s=i.length;r<s;r++){let a=i[r].name||String(r);this.morphTargetInfluences.push(0),this.morphTargetDictionary[a]=r}}}}};function Pd(n,e,t,i,r,s,a){let o=Mc.distanceSqToPoint(n);if(o<t){let l=new b;Mc.closestPointToPoint(n,l),l.applyMatrix4(i);let c=r.ray.origin.distanceTo(l);if(c<r.near||c>r.far)return;s.push({distance:c,distanceToRay:Math.sqrt(o),point:l,index:e,face:null,faceIndex:null,barycoord:null,object:a})}}var pt=class extends Gt{constructor(e,t,i,r,s,a,o,l,c){super(e,t,i,r,s,a,o,l,c),this.isCanvasTexture=!0,this.needsUpdate=!0}},nn=class{constructor(){this.type="Curve",this.arcLengthDivisions=200}getPoint(){return console.warn("THREE.Curve: .getPoint() not implemented."),null}getPointAt(e,t){let i=this.getUtoTmapping(e);return this.getPoint(i,t)}getPoints(e=5){let t=[];for(let i=0;i<=e;i++)t.push(this.getPoint(i/e));return t}getSpacedPoints(e=5){let t=[];for(let i=0;i<=e;i++)t.push(this.getPointAt(i/e));return t}getLength(){let e=this.getLengths();return e[e.length-1]}getLengths(e=this.arcLengthDivisions){if(this.cacheArcLengths&&this.cacheArcLengths.length===e+1&&!this.needsUpdate)return this.cacheArcLengths;this.needsUpdate=!1;let t=[],i,r=this.getPoint(0),s=0;t.push(0);for(let a=1;a<=e;a++)i=this.getPoint(a/e),s+=i.distanceTo(r),t.push(s),r=i;return this.cacheArcLengths=t,t}updateArcLengths(){this.needsUpdate=!0,this.getLengths()}getUtoTmapping(e,t){let i=this.getLengths(),r=0,s=i.length,a;a=t||e*i[s-1];let o,l=0,c=s-1;for(;l<=c;)if(r=Math.floor(l+(c-l)/2),o=i[r]-a,o<0)l=r+1;else{if(!(o>0)){c=r;break}c=r-1}if(r=c,i[r]===a)return r/(s-1);let h=i[r];return(r+(a-h)/(i[r+1]-h))/(s-1)}getTangent(e,t){let r=e-1e-4,s=e+1e-4;r<0&&(r=0),s>1&&(s=1);let a=this.getPoint(r),o=this.getPoint(s),l=t||(a.isVector2?new ne:new b);return l.copy(o).sub(a).normalize(),l}getTangentAt(e,t){let i=this.getUtoTmapping(e);return this.getTangent(i,t)}computeFrenetFrames(e,t){let i=new b,r=[],s=[],a=[],o=new b,l=new Ce;for(let p=0;p<=e;p++){let m=p/e;r[p]=this.getTangentAt(m,new b)}s[0]=new b,a[0]=new b;let c=Number.MAX_VALUE,h=Math.abs(r[0].x),d=Math.abs(r[0].y),u=Math.abs(r[0].z);h<=c&&(c=h,i.set(1,0,0)),d<=c&&(c=d,i.set(0,1,0)),u<=c&&i.set(0,0,1),o.crossVectors(r[0],i).normalize(),s[0].crossVectors(r[0],o),a[0].crossVectors(r[0],s[0]);for(let p=1;p<=e;p++){if(s[p]=s[p-1].clone(),a[p]=a[p-1].clone(),o.crossVectors(r[p-1],r[p]),o.length()>Number.EPSILON){o.normalize();let m=Math.acos(Ct(r[p-1].dot(r[p]),-1,1));s[p].applyMatrix4(l.makeRotationAxis(o,m))}a[p].crossVectors(r[p],s[p])}if(t===!0){let p=Math.acos(Ct(s[0].dot(s[e]),-1,1));p/=e,r[0].dot(o.crossVectors(s[0],s[e]))>0&&(p=-p);for(let m=1;m<=e;m++)s[m].applyMatrix4(l.makeRotationAxis(r[m],p*m)),a[m].crossVectors(r[m],s[m])}return{tangents:r,normals:s,binormals:a}}clone(){return new this.constructor().copy(this)}copy(e){return this.arcLengthDivisions=e.arcLengthDivisions,this}toJSON(){let e={metadata:{version:4.6,type:"Curve",generator:"Curve.toJSON"}};return e.arcLengthDivisions=this.arcLengthDivisions,e.type=this.type,e}fromJSON(e){return this.arcLengthDivisions=e.arcLengthDivisions,this}},us=class extends nn{constructor(e=0,t=0,i=1,r=1,s=0,a=2*Math.PI,o=!1,l=0){super(),this.isEllipseCurve=!0,this.type="EllipseCurve",this.aX=e,this.aY=t,this.xRadius=i,this.yRadius=r,this.aStartAngle=s,this.aEndAngle=a,this.aClockwise=o,this.aRotation=l}getPoint(e,t=new ne){let i=t,r=2*Math.PI,s=this.aEndAngle-this.aStartAngle,a=Math.abs(s)<Number.EPSILON;for(;s<0;)s+=r;for(;s>r;)s-=r;s<Number.EPSILON&&(s=a?0:r),this.aClockwise!==!0||a||(s===r?s=-r:s-=r);let o=this.aStartAngle+e*s,l=this.aX+this.xRadius*Math.cos(o),c=this.aY+this.yRadius*Math.sin(o);if(this.aRotation!==0){let h=Math.cos(this.aRotation),d=Math.sin(this.aRotation),u=l-this.aX,p=c-this.aY;l=u*h-p*d+this.aX,c=u*d+p*h+this.aY}return i.set(l,c)}copy(e){return super.copy(e),this.aX=e.aX,this.aY=e.aY,this.xRadius=e.xRadius,this.yRadius=e.yRadius,this.aStartAngle=e.aStartAngle,this.aEndAngle=e.aEndAngle,this.aClockwise=e.aClockwise,this.aRotation=e.aRotation,this}toJSON(){let e=super.toJSON();return e.aX=this.aX,e.aY=this.aY,e.xRadius=this.xRadius,e.yRadius=this.yRadius,e.aStartAngle=this.aStartAngle,e.aEndAngle=this.aEndAngle,e.aClockwise=this.aClockwise,e.aRotation=this.aRotation,e}fromJSON(e){return super.fromJSON(e),this.aX=e.aX,this.aY=e.aY,this.xRadius=e.xRadius,this.yRadius=e.yRadius,this.aStartAngle=e.aStartAngle,this.aEndAngle=e.aEndAngle,this.aClockwise=e.aClockwise,this.aRotation=e.aRotation,this}},bc=class extends us{constructor(e,t,i,r,s,a){super(e,t,i,i,r,s,a),this.isArcCurve=!0,this.type="ArcCurve"}};function ah(){let n=0,e=0,t=0,i=0;function r(s,a,o,l){n=s,e=o,t=-3*s+3*a-2*o-l,i=2*s-2*a+o+l}return{initCatmullRom:function(s,a,o,l,c){r(a,o,c*(o-s),c*(l-a))},initNonuniformCatmullRom:function(s,a,o,l,c,h,d){let u=(a-s)/c-(o-s)/(c+h)+(o-a)/h,p=(o-a)/h-(l-a)/(h+d)+(l-o)/d;u*=h,p*=h,r(a,o,u,p)},calc:function(s){let a=s*s;return n+e*s+t*a+i*(a*s)}}}var ma=new b,ml=new ah,gl=new ah,vl=new ah,Sc=class extends nn{constructor(e=[],t=!1,i="centripetal",r=.5){super(),this.isCatmullRomCurve3=!0,this.type="CatmullRomCurve3",this.points=e,this.closed=t,this.curveType=i,this.tension=r}getPoint(e,t=new b){let i=t,r=this.points,s=r.length,a=(s-(this.closed?0:1))*e,o,l,c=Math.floor(a),h=a-c;this.closed?c+=c>0?0:(Math.floor(Math.abs(c)/s)+1)*s:h===0&&c===s-1&&(c=s-2,h=1),this.closed||c>0?o=r[(c-1)%s]:(ma.subVectors(r[0],r[1]).add(r[0]),o=ma);let d=r[c%s],u=r[(c+1)%s];if(this.closed||c+2<s?l=r[(c+2)%s]:(ma.subVectors(r[s-1],r[s-2]).add(r[s-1]),l=ma),this.curveType==="centripetal"||this.curveType==="chordal"){let p=this.curveType==="chordal"?.5:.25,m=Math.pow(o.distanceToSquared(d),p),g=Math.pow(d.distanceToSquared(u),p),f=Math.pow(u.distanceToSquared(l),p);g<1e-4&&(g=1),m<1e-4&&(m=g),f<1e-4&&(f=g),ml.initNonuniformCatmullRom(o.x,d.x,u.x,l.x,m,g,f),gl.initNonuniformCatmullRom(o.y,d.y,u.y,l.y,m,g,f),vl.initNonuniformCatmullRom(o.z,d.z,u.z,l.z,m,g,f)}else this.curveType==="catmullrom"&&(ml.initCatmullRom(o.x,d.x,u.x,l.x,this.tension),gl.initCatmullRom(o.y,d.y,u.y,l.y,this.tension),vl.initCatmullRom(o.z,d.z,u.z,l.z,this.tension));return i.set(ml.calc(h),gl.calc(h),vl.calc(h)),i}copy(e){super.copy(e),this.points=[];for(let t=0,i=e.points.length;t<i;t++){let r=e.points[t];this.points.push(r.clone())}return this.closed=e.closed,this.curveType=e.curveType,this.tension=e.tension,this}toJSON(){let e=super.toJSON();e.points=[];for(let t=0,i=this.points.length;t<i;t++){let r=this.points[t];e.points.push(r.toArray())}return e.closed=this.closed,e.curveType=this.curveType,e.tension=this.tension,e}fromJSON(e){super.fromJSON(e),this.points=[];for(let t=0,i=e.points.length;t<i;t++){let r=e.points[t];this.points.push(new b().fromArray(r))}return this.closed=e.closed,this.curveType=e.curveType,this.tension=e.tension,this}};function Id(n,e,t,i,r){let s=.5*(i-e),a=.5*(r-t),o=n*n;return(2*t-2*i+s+a)*(n*o)+(-3*t+3*i-2*s-a)*o+s*n+t}function ns(n,e,t,i){return(function(r,s){let a=1-r;return a*a*s})(n,e)+(function(r,s){return 2*(1-r)*r*s})(n,t)+(function(r,s){return r*r*s})(n,i)}function is(n,e,t,i,r){return(function(s,a){let o=1-s;return o*o*o*a})(n,e)+(function(s,a){let o=1-s;return 3*o*o*s*a})(n,t)+(function(s,a){return 3*(1-s)*s*s*a})(n,i)+(function(s,a){return s*s*s*a})(n,r)}var Va=class extends nn{constructor(e=new ne,t=new ne,i=new ne,r=new ne){super(),this.isCubicBezierCurve=!0,this.type="CubicBezierCurve",this.v0=e,this.v1=t,this.v2=i,this.v3=r}getPoint(e,t=new ne){let i=t,r=this.v0,s=this.v1,a=this.v2,o=this.v3;return i.set(is(e,r.x,s.x,a.x,o.x),is(e,r.y,s.y,a.y,o.y)),i}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this.v3.copy(e.v3),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e.v3=this.v3.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this.v3.fromArray(e.v3),this}},Tc=class extends nn{constructor(e=new b,t=new b,i=new b,r=new b){super(),this.isCubicBezierCurve3=!0,this.type="CubicBezierCurve3",this.v0=e,this.v1=t,this.v2=i,this.v3=r}getPoint(e,t=new b){let i=t,r=this.v0,s=this.v1,a=this.v2,o=this.v3;return i.set(is(e,r.x,s.x,a.x,o.x),is(e,r.y,s.y,a.y,o.y),is(e,r.z,s.z,a.z,o.z)),i}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this.v3.copy(e.v3),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e.v3=this.v3.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this.v3.fromArray(e.v3),this}},Wa=class extends nn{constructor(e=new ne,t=new ne){super(),this.isLineCurve=!0,this.type="LineCurve",this.v1=e,this.v2=t}getPoint(e,t=new ne){let i=t;return e===1?i.copy(this.v2):(i.copy(this.v2).sub(this.v1),i.multiplyScalar(e).add(this.v1)),i}getPointAt(e,t){return this.getPoint(e,t)}getTangent(e,t=new ne){return t.subVectors(this.v2,this.v1).normalize()}getTangentAt(e,t){return this.getTangent(e,t)}copy(e){return super.copy(e),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},Ec=class extends nn{constructor(e=new b,t=new b){super(),this.isLineCurve3=!0,this.type="LineCurve3",this.v1=e,this.v2=t}getPoint(e,t=new b){let i=t;return e===1?i.copy(this.v2):(i.copy(this.v2).sub(this.v1),i.multiplyScalar(e).add(this.v1)),i}getPointAt(e,t){return this.getPoint(e,t)}getTangent(e,t=new b){return t.subVectors(this.v2,this.v1).normalize()}getTangentAt(e,t){return this.getTangent(e,t)}copy(e){return super.copy(e),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},Xa=class extends nn{constructor(e=new ne,t=new ne,i=new ne){super(),this.isQuadraticBezierCurve=!0,this.type="QuadraticBezierCurve",this.v0=e,this.v1=t,this.v2=i}getPoint(e,t=new ne){let i=t,r=this.v0,s=this.v1,a=this.v2;return i.set(ns(e,r.x,s.x,a.x),ns(e,r.y,s.y,a.y)),i}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},ja=class extends nn{constructor(e=new b,t=new b,i=new b){super(),this.isQuadraticBezierCurve3=!0,this.type="QuadraticBezierCurve3",this.v0=e,this.v1=t,this.v2=i}getPoint(e,t=new b){let i=t,r=this.v0,s=this.v1,a=this.v2;return i.set(ns(e,r.x,s.x,a.x),ns(e,r.y,s.y,a.y),ns(e,r.z,s.z,a.z)),i}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},qa=class extends nn{constructor(e=[]){super(),this.isSplineCurve=!0,this.type="SplineCurve",this.points=e}getPoint(e,t=new ne){let i=t,r=this.points,s=(r.length-1)*e,a=Math.floor(s),o=s-a,l=r[a===0?a:a-1],c=r[a],h=r[a>r.length-2?r.length-1:a+1],d=r[a>r.length-3?r.length-1:a+2];return i.set(Id(o,l.x,c.x,h.x,d.x),Id(o,l.y,c.y,h.y,d.y)),i}copy(e){super.copy(e),this.points=[];for(let t=0,i=e.points.length;t<i;t++){let r=e.points[t];this.points.push(r.clone())}return this}toJSON(){let e=super.toJSON();e.points=[];for(let t=0,i=this.points.length;t<i;t++){let r=this.points[t];e.points.push(r.toArray())}return e}fromJSON(e){super.fromJSON(e),this.points=[];for(let t=0,i=e.points.length;t<i;t++){let r=e.points[t];this.points.push(new ne().fromArray(r))}return this}},Ya=Object.freeze({__proto__:null,ArcCurve:bc,CatmullRomCurve3:Sc,CubicBezierCurve:Va,CubicBezierCurve3:Tc,EllipseCurve:us,LineCurve:Wa,LineCurve3:Ec,QuadraticBezierCurve:Xa,QuadraticBezierCurve3:ja,SplineCurve:qa}),wc=class extends nn{constructor(){super(),this.type="CurvePath",this.curves=[],this.autoClose=!1}add(e){this.curves.push(e)}closePath(){let e=this.curves[0].getPoint(0),t=this.curves[this.curves.length-1].getPoint(1);if(!e.equals(t)){let i=e.isVector2===!0?"LineCurve":"LineCurve3";this.curves.push(new Ya[i](t,e))}return this}getPoint(e,t){let i=e*this.getLength(),r=this.getCurveLengths(),s=0;for(;s<r.length;){if(r[s]>=i){let a=r[s]-i,o=this.curves[s],l=o.getLength(),c=l===0?0:1-a/l;return o.getPointAt(c,t)}s++}return null}getLength(){let e=this.getCurveLengths();return e[e.length-1]}updateArcLengths(){this.needsUpdate=!0,this.cacheLengths=null,this.getCurveLengths()}getCurveLengths(){if(this.cacheLengths&&this.cacheLengths.length===this.curves.length)return this.cacheLengths;let e=[],t=0;for(let i=0,r=this.curves.length;i<r;i++)t+=this.curves[i].getLength(),e.push(t);return this.cacheLengths=e,e}getSpacedPoints(e=40){let t=[];for(let i=0;i<=e;i++)t.push(this.getPoint(i/e));return this.autoClose&&t.push(t[0]),t}getPoints(e=12){let t=[],i;for(let r=0,s=this.curves;r<s.length;r++){let a=s[r],o=a.isEllipseCurve?2*e:a.isLineCurve||a.isLineCurve3?1:a.isSplineCurve?e*a.points.length:e,l=a.getPoints(o);for(let c=0;c<l.length;c++){let h=l[c];i&&i.equals(h)||(t.push(h),i=h)}}return this.autoClose&&t.length>1&&!t[t.length-1].equals(t[0])&&t.push(t[0]),t}copy(e){super.copy(e),this.curves=[];for(let t=0,i=e.curves.length;t<i;t++){let r=e.curves[t];this.curves.push(r.clone())}return this.autoClose=e.autoClose,this}toJSON(){let e=super.toJSON();e.autoClose=this.autoClose,e.curves=[];for(let t=0,i=this.curves.length;t<i;t++){let r=this.curves[t];e.curves.push(r.toJSON())}return e}fromJSON(e){super.fromJSON(e),this.autoClose=e.autoClose,this.curves=[];for(let t=0,i=e.curves.length;t<i;t++){let r=e.curves[t];this.curves.push(new Ya[r.type]().fromJSON(r))}return this}},ds=class extends wc{constructor(e){super(),this.type="Path",this.currentPoint=new ne,e&&this.setFromPoints(e)}setFromPoints(e){this.moveTo(e[0].x,e[0].y);for(let t=1,i=e.length;t<i;t++)this.lineTo(e[t].x,e[t].y);return this}moveTo(e,t){return this.currentPoint.set(e,t),this}lineTo(e,t){let i=new Wa(this.currentPoint.clone(),new ne(e,t));return this.curves.push(i),this.currentPoint.set(e,t),this}quadraticCurveTo(e,t,i,r){let s=new Xa(this.currentPoint.clone(),new ne(e,t),new ne(i,r));return this.curves.push(s),this.currentPoint.set(i,r),this}bezierCurveTo(e,t,i,r,s,a){let o=new Va(this.currentPoint.clone(),new ne(e,t),new ne(i,r),new ne(s,a));return this.curves.push(o),this.currentPoint.set(s,a),this}splineThru(e){let t=[this.currentPoint.clone()].concat(e),i=new qa(t);return this.curves.push(i),this.currentPoint.copy(e[e.length-1]),this}arc(e,t,i,r,s,a){let o=this.currentPoint.x,l=this.currentPoint.y;return this.absarc(e+o,t+l,i,r,s,a),this}absarc(e,t,i,r,s,a){return this.absellipse(e,t,i,i,r,s,a),this}ellipse(e,t,i,r,s,a,o,l){let c=this.currentPoint.x,h=this.currentPoint.y;return this.absellipse(e+c,t+h,i,r,s,a,o,l),this}absellipse(e,t,i,r,s,a,o,l){let c=new us(e,t,i,r,s,a,o,l);if(this.curves.length>0){let d=c.getPoint(0);d.equals(this.currentPoint)||this.lineTo(d.x,d.y)}this.curves.push(c);let h=c.getPoint(1);return this.currentPoint.copy(h),this}copy(e){return super.copy(e),this.currentPoint.copy(e.currentPoint),this}toJSON(){let e=super.toJSON();return e.currentPoint=this.currentPoint.toArray(),e}fromJSON(e){return super.fromJSON(e),this.currentPoint.fromArray(e.currentPoint),this}},$a=class n extends We{constructor(e=[new ne(0,-.5),new ne(.5,0),new ne(0,.5)],t=12,i=0,r=2*Math.PI){super(),this.type="LatheGeometry",this.parameters={points:e,segments:t,phiStart:i,phiLength:r},t=Math.floor(t),r=Ct(r,0,2*Math.PI);let s=[],a=[],o=[],l=[],c=[],h=1/t,d=new b,u=new ne,p=new b,m=new b,g=new b,f=0,v=0;for(let y=0;y<=e.length-1;y++)switch(y){case 0:f=e[y+1].x-e[y].x,v=e[y+1].y-e[y].y,p.x=1*v,p.y=-f,p.z=0*v,g.copy(p),p.normalize(),l.push(p.x,p.y,p.z);break;case e.length-1:l.push(g.x,g.y,g.z);break;default:f=e[y+1].x-e[y].x,v=e[y+1].y-e[y].y,p.x=1*v,p.y=-f,p.z=0*v,m.copy(p),p.x+=g.x,p.y+=g.y,p.z+=g.z,p.normalize(),l.push(p.x,p.y,p.z),g.copy(m)}for(let y=0;y<=t;y++){let x=i+y*h*r,_=Math.sin(x),M=Math.cos(x);for(let T=0;T<=e.length-1;T++){d.x=e[T].x*_,d.y=e[T].y,d.z=e[T].x*M,a.push(d.x,d.y,d.z),u.x=y/t,u.y=T/(e.length-1),o.push(u.x,u.y);let C=l[3*T+0]*_,I=l[3*T+1],D=l[3*T+0]*M;c.push(C,I,D)}}for(let y=0;y<t;y++)for(let x=0;x<e.length-1;x++){let _=x+y*e.length,M=_,T=_+e.length,C=_+e.length+1,I=_+1;s.push(M,T,I),s.push(C,I,T)}this.setIndex(s),this.setAttribute("position",new be(a,3)),this.setAttribute("uv",new be(o,2)),this.setAttribute("normal",new be(c,3))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.points,e.segments,e.phiStart,e.phiLength)}},xn=class n extends $a{constructor(e=1,t=1,i=4,r=8){let s=new ds;s.absarc(0,-t/2,e,1.5*Math.PI,0),s.absarc(0,t/2,e,0,.5*Math.PI),super(s.getPoints(i),r),this.type="CapsuleGeometry",this.parameters={radius:e,length:t,capSegments:i,radialSegments:r}}static fromJSON(e){return new n(e.radius,e.length,e.capSegments,e.radialSegments)}},Ac=class n extends We{constructor(e=1,t=32,i=0,r=2*Math.PI){super(),this.type="CircleGeometry",this.parameters={radius:e,segments:t,thetaStart:i,thetaLength:r},t=Math.max(3,t);let s=[],a=[],o=[],l=[],c=new b,h=new ne;a.push(0,0,0),o.push(0,0,1),l.push(.5,.5);for(let d=0,u=3;d<=t;d++,u+=3){let p=i+d/t*r;c.x=e*Math.cos(p),c.y=e*Math.sin(p),a.push(c.x,c.y,c.z),o.push(0,0,1),h.x=(a[u]/e+1)/2,h.y=(a[u+1]/e+1)/2,l.push(h.x,h.y)}for(let d=1;d<=t;d++)s.push(d,d+1,0);this.setIndex(s),this.setAttribute("position",new be(a,3)),this.setAttribute("normal",new be(o,3)),this.setAttribute("uv",new be(l,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.radius,e.segments,e.thetaStart,e.thetaLength)}},Zt=class n extends We{constructor(e=1,t=1,i=1,r=32,s=1,a=!1,o=0,l=2*Math.PI){super(),this.type="CylinderGeometry",this.parameters={radiusTop:e,radiusBottom:t,height:i,radialSegments:r,heightSegments:s,openEnded:a,thetaStart:o,thetaLength:l};let c=this;r=Math.floor(r),s=Math.floor(s);let h=[],d=[],u=[],p=[],m=0,g=[],f=i/2,v=0;function y(x){let _=m,M=new ne,T=new b,C=0,I=x===!0?e:t,D=x===!0?1:-1;for(let O=1;O<=r;O++)d.push(0,f*D,0),u.push(0,D,0),p.push(.5,.5),m++;let B=m;for(let O=0;O<=r;O++){let z=O/r*l+o,X=Math.cos(z),V=Math.sin(z);T.x=I*V,T.y=f*D,T.z=I*X,d.push(T.x,T.y,T.z),u.push(0,D,0),M.x=.5*X+.5,M.y=.5*V*D+.5,p.push(M.x,M.y),m++}for(let O=0;O<r;O++){let z=_+O,X=B+O;x===!0?h.push(X,X+1,z):h.push(X+1,X,z),C+=3}c.addGroup(v,C,x===!0?1:2),v+=C}(function(){let x=new b,_=new b,M=0,T=(t-e)/i;for(let C=0;C<=s;C++){let I=[],D=C/s,B=D*(t-e)+e;for(let O=0;O<=r;O++){let z=O/r,X=z*l+o,V=Math.sin(X),Y=Math.cos(X);_.x=B*V,_.y=-D*i+f,_.z=B*Y,d.push(_.x,_.y,_.z),x.set(V,T,Y).normalize(),u.push(x.x,x.y,x.z),p.push(z,1-D),I.push(m++)}g.push(I)}for(let C=0;C<r;C++)for(let I=0;I<s;I++){let D=g[I][C],B=g[I+1][C],O=g[I+1][C+1],z=g[I][C+1];(e>0||I!==0)&&(h.push(D,B,z),M+=3),(t>0||I!==s-1)&&(h.push(B,O,z),M+=3)}c.addGroup(v,M,0),v+=M})(),a===!1&&(e>0&&y(!0),t>0&&y(!1)),this.setIndex(h),this.setAttribute("position",new be(d,3)),this.setAttribute("normal",new be(u,3)),this.setAttribute("uv",new be(p,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.radiusTop,e.radiusBottom,e.height,e.radialSegments,e.heightSegments,e.openEnded,e.thetaStart,e.thetaLength)}},Ui=class n extends Zt{constructor(e=1,t=1,i=32,r=1,s=!1,a=0,o=2*Math.PI){super(0,e,t,i,r,s,a,o),this.type="ConeGeometry",this.parameters={radius:e,height:t,radialSegments:i,heightSegments:r,openEnded:s,thetaStart:a,thetaLength:o}}static fromJSON(e){return new n(e.radius,e.height,e.radialSegments,e.heightSegments,e.openEnded,e.thetaStart,e.thetaLength)}},Di=class n extends We{constructor(e=[],t=[],i=1,r=0){super(),this.type="PolyhedronGeometry",this.parameters={vertices:e,indices:t,radius:i,detail:r};let s=[],a=[];function o(u,p,m,g){let f=g+1,v=[];for(let y=0;y<=f;y++){v[y]=[];let x=u.clone().lerp(m,y/f),_=p.clone().lerp(m,y/f),M=f-y;for(let T=0;T<=M;T++)v[y][T]=T===0&&y===f?x:x.clone().lerp(_,T/M)}for(let y=0;y<f;y++)for(let x=0;x<2*(f-y)-1;x++){let _=Math.floor(x/2);x%2==0?(l(v[y][_+1]),l(v[y+1][_]),l(v[y][_])):(l(v[y][_+1]),l(v[y+1][_+1]),l(v[y+1][_]))}}function l(u){s.push(u.x,u.y,u.z)}function c(u,p){let m=3*u;p.x=e[m+0],p.y=e[m+1],p.z=e[m+2]}function h(u,p,m,g){g<0&&u.x===1&&(a[p]=u.x-1),m.x===0&&m.z===0&&(a[p]=g/2/Math.PI+.5)}function d(u){return Math.atan2(u.z,-u.x)}(function(u){let p=new b,m=new b,g=new b;for(let f=0;f<t.length;f+=3)c(t[f+0],p),c(t[f+1],m),c(t[f+2],g),o(p,m,g,u)})(r),(function(u){let p=new b;for(let m=0;m<s.length;m+=3)p.x=s[m+0],p.y=s[m+1],p.z=s[m+2],p.normalize().multiplyScalar(u),s[m+0]=p.x,s[m+1]=p.y,s[m+2]=p.z})(i),(function(){let u=new b;for(let m=0;m<s.length;m+=3){u.x=s[m+0],u.y=s[m+1],u.z=s[m+2];let g=d(u)/2/Math.PI+.5,f=(p=u,Math.atan2(-p.y,Math.sqrt(p.x*p.x+p.z*p.z))/Math.PI+.5);a.push(g,1-f)}var p;(function(){let m=new b,g=new b,f=new b,v=new b,y=new ne,x=new ne,_=new ne;for(let M=0,T=0;M<s.length;M+=9,T+=6){m.set(s[M+0],s[M+1],s[M+2]),g.set(s[M+3],s[M+4],s[M+5]),f.set(s[M+6],s[M+7],s[M+8]),y.set(a[T+0],a[T+1]),x.set(a[T+2],a[T+3]),_.set(a[T+4],a[T+5]),v.copy(m).add(g).add(f).divideScalar(3);let C=d(v);h(y,T+0,m,C),h(x,T+2,g,C),h(_,T+4,f,C)}})(),(function(){for(let m=0;m<a.length;m+=6){let g=a[m+0],f=a[m+2],v=a[m+4],y=Math.max(g,f,v),x=Math.min(g,f,v);y>.9&&x<.1&&(g<.2&&(a[m+0]+=1),f<.2&&(a[m+2]+=1),v<.2&&(a[m+4]+=1))}})()})(),this.setAttribute("position",new be(s,3)),this.setAttribute("normal",new be(s.slice(),3)),this.setAttribute("uv",new be(a,2)),r===0?this.computeVertexNormals():this.normalizeNormals()}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.vertices,e.indices,e.radius,e.details)}},Rc=class n extends Di{constructor(e=1,t=0){let i=(1+Math.sqrt(5))/2,r=1/i;super([-1,-1,-1,-1,-1,1,-1,1,-1,-1,1,1,1,-1,-1,1,-1,1,1,1,-1,1,1,1,0,-r,-i,0,-r,i,0,r,-i,0,r,i,-r,-i,0,-r,i,0,r,-i,0,r,i,0,-i,0,-r,i,0,-r,-i,0,r,i,0,r],[3,11,7,3,7,15,3,15,13,7,19,17,7,17,6,7,6,15,17,4,8,17,8,10,17,10,6,8,0,16,8,16,2,8,2,10,0,12,1,0,1,18,0,18,16,6,10,2,6,2,13,6,13,15,2,16,18,2,18,3,2,3,13,18,1,9,18,9,11,18,11,3,4,14,12,4,12,0,4,0,8,11,9,5,11,5,19,11,19,7,19,5,14,19,14,4,19,4,17,1,12,14,1,14,5,1,5,9],e,t),this.type="DodecahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new n(e.radius,e.detail)}},ga=new b,va=new b,yl=new b,ya=new Hn,Cc=class extends We{constructor(e=null,t=1){if(super(),this.type="EdgesGeometry",this.parameters={geometry:e,thresholdAngle:t},e!==null){let r=Math.pow(10,4),s=Math.cos(Aa*t),a=e.getIndex(),o=e.getAttribute("position"),l=a?a.count:o.count,c=[0,0,0],h=["a","b","c"],d=new Array(3),u={},p=[];for(let m=0;m<l;m+=3){a?(c[0]=a.getX(m),c[1]=a.getX(m+1),c[2]=a.getX(m+2)):(c[0]=m,c[1]=m+1,c[2]=m+2);let{a:g,b:f,c:v}=ya;if(g.fromBufferAttribute(o,c[0]),f.fromBufferAttribute(o,c[1]),v.fromBufferAttribute(o,c[2]),ya.getNormal(yl),d[0]=`${Math.round(g.x*r)},${Math.round(g.y*r)},${Math.round(g.z*r)}`,d[1]=`${Math.round(f.x*r)},${Math.round(f.y*r)},${Math.round(f.z*r)}`,d[2]=`${Math.round(v.x*r)},${Math.round(v.y*r)},${Math.round(v.z*r)}`,d[0]!==d[1]&&d[1]!==d[2]&&d[2]!==d[0])for(let y=0;y<3;y++){let x=(y+1)%3,_=d[y],M=d[x],T=ya[h[y]],C=ya[h[x]],I=`${_}_${M}`,D=`${M}_${_}`;D in u&&u[D]?(yl.dot(u[D].normal)<=s&&(p.push(T.x,T.y,T.z),p.push(C.x,C.y,C.z)),u[D]=null):I in u||(u[I]={index0:c[y],index1:c[x],normal:yl.clone()})}}for(let m in u)if(u[m]){let{index0:g,index1:f}=u[m];ga.fromBufferAttribute(o,g),va.fromBufferAttribute(o,f),p.push(ga.x,ga.y,ga.z),p.push(va.x,va.y,va.z)}this.setAttribute("position",new be(p,3))}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}},Ka=class extends ds{constructor(e){super(e),this.uuid=Vn(),this.type="Shape",this.holes=[]}getPointsHoles(e){let t=[];for(let i=0,r=this.holes.length;i<r;i++)t[i]=this.holes[i].getPoints(e);return t}extractPoints(e){return{shape:this.getPoints(e),holes:this.getPointsHoles(e)}}copy(e){super.copy(e),this.holes=[];for(let t=0,i=e.holes.length;t<i;t++){let r=e.holes[t];this.holes.push(r.clone())}return this}toJSON(){let e=super.toJSON();e.uuid=this.uuid,e.holes=[];for(let t=0,i=this.holes.length;t<i;t++){let r=this.holes[t];e.holes.push(r.toJSON())}return e}fromJSON(e){super.fromJSON(e),this.uuid=e.uuid,this.holes=[];for(let t=0,i=e.holes.length;t<i;t++){let r=e.holes[t];this.holes.push(new ds().fromJSON(r))}return this}},R0=function(n,e,t=2){let i=e&&e.length,r=i?e[0]*t:n.length,s=Ld(n,0,r,t,!0),a=[];if(!s||s.next===s.prev)return a;let o,l,c,h,d,u,p;if(i&&(s=(function(m,g,f,v){let y=[],x,_,M,T,C;for(x=0,_=g.length;x<_;x++)M=g[x]*v,T=x<_-1?g[x+1]*v:m.length,C=Ld(m,M,T,v,!1),C===C.next&&(C.steiner=!0),y.push(O0(C));for(y.sort(U0),x=0;x<y.length;x++)f=D0(y[x],f);return f})(n,e,s,t)),n.length>80*t){o=c=n[0],l=h=n[1];for(let m=t;m<r;m+=t)d=n[m],u=n[m+1],d<o&&(o=d),u<l&&(l=u),d>c&&(c=d),u>h&&(h=u);p=Math.max(c-o,h-l),p=p!==0?32767/p:0}return ps(s,a,t,o,l,p,0),a};function Ld(n,e,t,i,r){let s,a;if(r===(function(o,l,c,h){let d=0;for(let u=l,p=c-h;u<c;u+=h)d+=(o[p]-o[u])*(o[u+1]+o[p+1]),p=u;return d})(n,e,t,i)>0)for(s=e;s<t;s+=i)a=Ud(s,n[s],n[s+1],a);else for(s=t-i;s>=e;s-=i)a=Ud(s,n[s],n[s+1],a);return a&&oo(a,a.next)&&(ms(a),a=a.next),a}function Ni(n,e){if(!n)return n;e||(e=n);let t,i=n;do if(t=!1,i.steiner||!oo(i,i.next)&&ht(i.prev,i,i.next)!==0)i=i.next;else{if(ms(i),i=e=i.prev,i===i.next)break;t=!0}while(t||i!==e);return e}function ps(n,e,t,i,r,s,a){if(!n)return;!a&&s&&(function(h,d,u,p){let m=h;do m.z===0&&(m.z=Pc(m.x,m.y,d,u,p)),m.prevZ=m.prev,m.nextZ=m.next,m=m.next;while(m!==h);m.prevZ.nextZ=null,m.prevZ=null,(function(g){let f,v,y,x,_,M,T,C,I=1;do{for(v=g,g=null,_=null,M=0;v;){for(M++,y=v,T=0,f=0;f<I&&(T++,y=y.nextZ,y);f++);for(C=I;T>0||C>0&&y;)T!==0&&(C===0||!y||v.z<=y.z)?(x=v,v=v.nextZ,T--):(x=y,y=y.nextZ,C--),_?_.nextZ=x:g=x,x.prevZ=_,_=x;v=y}_.nextZ=null,I*=2}while(M>1)})(m)})(n,i,r,s);let o,l,c=n;for(;n.prev!==n.next;)if(o=n.prev,l=n.next,s?P0(n,i,r,s):C0(n))e.push(o.i/t|0),e.push(n.i/t|0),e.push(l.i/t|0),ms(n),n=l.next,c=l.next;else if((n=l)===c){a?a===1?ps(n=I0(Ni(n),e,t),e,t,i,r,s,2):a===2&&L0(n,e,t,i,r,s):ps(Ni(n),e,t,i,r,s,1);break}}function C0(n){let e=n.prev,t=n,i=n.next;if(ht(e,t,i)>=0)return!1;let r=e.x,s=t.x,a=i.x,o=e.y,l=t.y,c=i.y,h=r<s?r<a?r:a:s<a?s:a,d=o<l?o<c?o:c:l<c?l:c,u=r>s?r>a?r:a:s>a?s:a,p=o>l?o>c?o:c:l>c?l:c,m=i.next;for(;m!==e;){if(m.x>=h&&m.x<=u&&m.y>=d&&m.y<=p&&pr(r,o,s,l,a,c,m.x,m.y)&&ht(m.prev,m,m.next)>=0)return!1;m=m.next}return!0}function P0(n,e,t,i){let r=n.prev,s=n,a=n.next;if(ht(r,s,a)>=0)return!1;let o=r.x,l=s.x,c=a.x,h=r.y,d=s.y,u=a.y,p=o<l?o<c?o:c:l<c?l:c,m=h<d?h<u?h:u:d<u?d:u,g=o>l?o>c?o:c:l>c?l:c,f=h>d?h>u?h:u:d>u?d:u,v=Pc(p,m,e,t,i),y=Pc(g,f,e,t,i),x=n.prevZ,_=n.nextZ;for(;x&&x.z>=v&&_&&_.z<=y;){if(x.x>=p&&x.x<=g&&x.y>=m&&x.y<=f&&x!==r&&x!==a&&pr(o,h,l,d,c,u,x.x,x.y)&&ht(x.prev,x,x.next)>=0||(x=x.prevZ,_.x>=p&&_.x<=g&&_.y>=m&&_.y<=f&&_!==r&&_!==a&&pr(o,h,l,d,c,u,_.x,_.y)&&ht(_.prev,_,_.next)>=0))return!1;_=_.nextZ}for(;x&&x.z>=v;){if(x.x>=p&&x.x<=g&&x.y>=m&&x.y<=f&&x!==r&&x!==a&&pr(o,h,l,d,c,u,x.x,x.y)&&ht(x.prev,x,x.next)>=0)return!1;x=x.prevZ}for(;_&&_.z<=y;){if(_.x>=p&&_.x<=g&&_.y>=m&&_.y<=f&&_!==r&&_!==a&&pr(o,h,l,d,c,u,_.x,_.y)&&ht(_.prev,_,_.next)>=0)return!1;_=_.nextZ}return!0}function I0(n,e,t){let i=n;do{let r=i.prev,s=i.next.next;!oo(r,s)&&hp(r,i,i.next,s)&&fs(r,s)&&fs(s,r)&&(e.push(r.i/t|0),e.push(i.i/t|0),e.push(s.i/t|0),ms(i),ms(i.next),i=n=s),i=i.next}while(i!==n);return Ni(i)}function L0(n,e,t,i,r,s){let a=n;do{let o=a.next.next;for(;o!==a.prev;){if(a.i!==o.i&&z0(a,o)){let l=up(a,o);return a=Ni(a,a.next),l=Ni(l,l.next),ps(a,e,t,i,r,s,0),void ps(l,e,t,i,r,s,0)}o=o.next}a=a.next}while(a!==n)}function U0(n,e){return n.x-e.x}function D0(n,e){let t=(function(r,s){let a,o=s,l=-1/0,c=r.x,h=r.y;do{if(h<=o.y&&h>=o.next.y&&o.next.y!==o.y){let f=o.x+(h-o.y)*(o.next.x-o.x)/(o.next.y-o.y);if(f<=c&&f>l&&(l=f,a=o.x<o.next.x?o:o.next,f===c))return a}o=o.next}while(o!==s);if(!a)return null;let d=a,u=a.x,p=a.y,m,g=1/0;o=a;do c>=o.x&&o.x>=u&&c!==o.x&&pr(h<p?c:l,h,u,p,h<p?l:c,h,o.x,o.y)&&(m=Math.abs(h-o.y)/(c-o.x),fs(o,r)&&(m<g||m===g&&(o.x>a.x||o.x===a.x&&N0(a,o)))&&(a=o,g=m)),o=o.next;while(o!==d);return a})(n,e);if(!t)return e;let i=up(t,n);return Ni(i,i.next),Ni(t,t.next)}function N0(n,e){return ht(n.prev,n,e.prev)<0&&ht(e.next,n,n.next)<0}function Pc(n,e,t,i,r){return(n=1431655765&((n=858993459&((n=252645135&((n=16711935&((n=(n-t)*r|0)|n<<8))|n<<4))|n<<2))|n<<1))|(e=1431655765&((e=858993459&((e=252645135&((e=16711935&((e=(e-i)*r|0)|e<<8))|e<<4))|e<<2))|e<<1))<<1}function O0(n){let e=n,t=n;do(e.x<t.x||e.x===t.x&&e.y<t.y)&&(t=e),e=e.next;while(e!==n);return t}function pr(n,e,t,i,r,s,a,o){return(r-a)*(e-o)>=(n-a)*(s-o)&&(n-a)*(i-o)>=(t-a)*(e-o)&&(t-a)*(s-o)>=(r-a)*(i-o)}function z0(n,e){return n.next.i!==e.i&&n.prev.i!==e.i&&!(function(t,i){let r=t;do{if(r.i!==t.i&&r.next.i!==t.i&&r.i!==i.i&&r.next.i!==i.i&&hp(r,r.next,t,i))return!0;r=r.next}while(r!==t);return!1})(n,e)&&(fs(n,e)&&fs(e,n)&&(function(t,i){let r=t,s=!1,a=(t.x+i.x)/2,o=(t.y+i.y)/2;do r.y>o!=r.next.y>o&&r.next.y!==r.y&&a<(r.next.x-r.x)*(o-r.y)/(r.next.y-r.y)+r.x&&(s=!s),r=r.next;while(r!==t);return s})(n,e)&&(ht(n.prev,n,e.prev)||ht(n,e.prev,e))||oo(n,e)&&ht(n.prev,n,n.next)>0&&ht(e.prev,e,e.next)>0)}function ht(n,e,t){return(e.y-n.y)*(t.x-e.x)-(e.x-n.x)*(t.y-e.y)}function oo(n,e){return n.x===e.x&&n.y===e.y}function hp(n,e,t,i){let r=_a(ht(n,e,t)),s=_a(ht(n,e,i)),a=_a(ht(t,i,n)),o=_a(ht(t,i,e));return r!==s&&a!==o||!(r!==0||!xa(n,t,e))||!(s!==0||!xa(n,i,e))||!(a!==0||!xa(t,n,i))||!(o!==0||!xa(t,e,i))}function xa(n,e,t){return e.x<=Math.max(n.x,t.x)&&e.x>=Math.min(n.x,t.x)&&e.y<=Math.max(n.y,t.y)&&e.y>=Math.min(n.y,t.y)}function _a(n){return n>0?1:n<0?-1:0}function fs(n,e){return ht(n.prev,n,n.next)<0?ht(n,e,n.next)>=0&&ht(n,n.prev,e)>=0:ht(n,e,n.prev)<0||ht(n,n.next,e)<0}function up(n,e){let t=new Ic(n.i,n.x,n.y),i=new Ic(e.i,e.x,e.y),r=n.next,s=e.prev;return n.next=e,e.prev=n,t.next=r,r.prev=t,i.next=t,t.prev=i,s.next=i,i.prev=s,i}function Ud(n,e,t,i){let r=new Ic(n,e,t);return i?(r.next=i.next,r.prev=i,i.next.prev=r,i.next=r):(r.prev=r,r.next=r),r}function ms(n){n.next.prev=n.prev,n.prev.next=n.next,n.prevZ&&(n.prevZ.nextZ=n.nextZ),n.nextZ&&(n.nextZ.prevZ=n.prevZ)}function Ic(n,e,t){this.i=n,this.x=e,this.y=t,this.prev=null,this.next=null,this.z=0,this.prevZ=null,this.nextZ=null,this.steiner=!1}var oi=class n{static area(e){let t=e.length,i=0;for(let r=t-1,s=0;s<t;r=s++)i+=e[r].x*e[s].y-e[s].x*e[r].y;return .5*i}static isClockWise(e){return n.area(e)<0}static triangulateShape(e,t){let i=[],r=[],s=[];Dd(e),Nd(i,e);let a=e.length;t.forEach(Dd);for(let l=0;l<t.length;l++)r.push(a),a+=t[l].length,Nd(i,t[l]);let o=R0(i,r);for(let l=0;l<o.length;l+=3)s.push(o.slice(l,l+3));return s}};function Dd(n){let e=n.length;e>2&&n[e-1].equals(n[0])&&n.pop()}function Nd(n,e){for(let t=0;t<e.length;t++)n.push(e[t].x),n.push(e[t].y)}var Lc=class n extends We{constructor(e=new Ka([new ne(.5,.5),new ne(-.5,.5),new ne(-.5,-.5),new ne(.5,-.5)]),t={}){super(),this.type="ExtrudeGeometry",this.parameters={shapes:e,options:t},e=Array.isArray(e)?e:[e];let i=this,r=[],s=[];for(let o=0,l=e.length;o<l;o++)a(e[o]);function a(o){let l=[],c=t.curveSegments!==void 0?t.curveSegments:12,h=t.steps!==void 0?t.steps:1,d=t.depth!==void 0?t.depth:1,u=t.bevelEnabled===void 0||t.bevelEnabled,p=t.bevelThickness!==void 0?t.bevelThickness:.2,m=t.bevelSize!==void 0?t.bevelSize:p-.1,g=t.bevelOffset!==void 0?t.bevelOffset:0,f=t.bevelSegments!==void 0?t.bevelSegments:3,v=t.extrudePath,y=t.UVGenerator!==void 0?t.UVGenerator:F0,x,_,M,T,C,I=!1;v&&(x=v.getSpacedPoints(h),I=!0,u=!1,_=v.computeFrenetFrames(h,!1),M=new b,T=new b,C=new b),u||(f=0,p=0,m=0,g=0);let D=o.extractPoints(c),B=D.shape,O=D.holes;if(!oi.isClockWise(B)){B=B.reverse();for(let U=0,R=O.length;U<R;U++){let L=O[U];oi.isClockWise(L)&&(O[U]=L.reverse())}}let z=oi.triangulateShape(B,O),X=B;for(let U=0,R=O.length;U<R;U++){let L=O[U];B=B.concat(L)}function V(U,R,L){return R||console.error("THREE.ExtrudeGeometry: vec does not exist"),U.clone().addScaledVector(R,L)}let Y=B.length,Z=z.length;function re(U,R,L){let S,P,H,Q=U.x-R.x,k=U.y-R.y,K=L.x-U.x,$=L.y-U.y,ee=Q*Q+k*k,ue=Q*$-k*K;if(Math.abs(ue)>Number.EPSILON){let he=Math.sqrt(ee),ye=Math.sqrt(K*K+$*$),Ae=R.x-k/he,Ve=R.y+Q/he,Fe=((L.x-$/ye-Ae)*$-(L.y+K/ye-Ve)*K)/(Q*$-k*K);S=Ae+Q*Fe-U.x,P=Ve+k*Fe-U.y;let xe=S*S+P*P;if(xe<=2)return new ne(S,P);H=Math.sqrt(xe/2)}else{let he=!1;Q>Number.EPSILON?K>Number.EPSILON&&(he=!0):Q<-Number.EPSILON?K<-Number.EPSILON&&(he=!0):Math.sign(k)===Math.sign($)&&(he=!0),he?(S=-k,P=Q,H=Math.sqrt(ee)):(S=Q,P=k,H=Math.sqrt(ee/2))}return new ne(S/H,P/H)}let ie=[];for(let U=0,R=X.length,L=R-1,S=U+1;U<R;U++,L++,S++)L===R&&(L=0),S===R&&(S=0),ie[U]=re(X[U],X[L],X[S]);let ge=[],_e,te=ie.concat();for(let U=0,R=O.length;U<R;U++){let L=O[U];_e=[];for(let S=0,P=L.length,H=P-1,Q=S+1;S<P;S++,H++,Q++)H===P&&(H=0),Q===P&&(Q=0),_e[S]=re(L[S],L[H],L[Q]);ge.push(_e),te=te.concat(_e)}for(let U=0;U<f;U++){let R=U/f,L=p*Math.cos(R*Math.PI/2),S=m*Math.sin(R*Math.PI/2)+g;for(let P=0,H=X.length;P<H;P++){let Q=V(X[P],ie[P],S);fe(Q.x,Q.y,-L)}for(let P=0,H=O.length;P<H;P++){let Q=O[P];_e=ge[P];for(let k=0,K=Q.length;k<K;k++){let $=V(Q[k],_e[k],S);fe($.x,$.y,-L)}}}let ae=m+g;for(let U=0;U<Y;U++){let R=u?V(B[U],te[U],ae):B[U];I?(T.copy(_.normals[0]).multiplyScalar(R.x),M.copy(_.binormals[0]).multiplyScalar(R.y),C.copy(x[0]).add(T).add(M),fe(C.x,C.y,C.z)):fe(R.x,R.y,0)}for(let U=1;U<=h;U++)for(let R=0;R<Y;R++){let L=u?V(B[R],te[R],ae):B[R];I?(T.copy(_.normals[U]).multiplyScalar(L.x),M.copy(_.binormals[U]).multiplyScalar(L.y),C.copy(x[U]).add(T).add(M),fe(C.x,C.y,C.z)):fe(L.x,L.y,d/h*U)}for(let U=f-1;U>=0;U--){let R=U/f,L=p*Math.cos(R*Math.PI/2),S=m*Math.sin(R*Math.PI/2)+g;for(let P=0,H=X.length;P<H;P++){let Q=V(X[P],ie[P],S);fe(Q.x,Q.y,d+L)}for(let P=0,H=O.length;P<H;P++){let Q=O[P];_e=ge[P];for(let k=0,K=Q.length;k<K;k++){let $=V(Q[k],_e[k],S);I?fe($.x,$.y+x[h-1].y,x[h-1].x+L):fe($.x,$.y,d+L)}}}function pe(U,R){let L=U.length;for(;--L>=0;){let S=L,P=L-1;P<0&&(P=U.length-1);for(let H=0,Q=h+2*f;H<Q;H++){let k=Y*H,K=Y*(H+1);A(R+S+k,R+P+k,R+P+K,R+S+K)}}}function fe(U,R,L){l.push(U),l.push(R),l.push(L)}function ce(U,R,L){w(U),w(R),w(L);let S=r.length/3,P=y.generateTopUV(i,r,S-3,S-2,S-1);N(P[0]),N(P[1]),N(P[2])}function A(U,R,L,S){w(U),w(R),w(S),w(R),w(L),w(S);let P=r.length/3,H=y.generateSideWallUV(i,r,P-6,P-3,P-2,P-1);N(H[0]),N(H[1]),N(H[3]),N(H[1]),N(H[2]),N(H[3])}function w(U){r.push(l[3*U+0]),r.push(l[3*U+1]),r.push(l[3*U+2])}function N(U){s.push(U.x),s.push(U.y)}(function(){let U=r.length/3;if(u){let R=0,L=Y*R;for(let S=0;S<Z;S++){let P=z[S];ce(P[2]+L,P[1]+L,P[0]+L)}R=h+2*f,L=Y*R;for(let S=0;S<Z;S++){let P=z[S];ce(P[0]+L,P[1]+L,P[2]+L)}}else{for(let R=0;R<Z;R++){let L=z[R];ce(L[2],L[1],L[0])}for(let R=0;R<Z;R++){let L=z[R];ce(L[0]+Y*h,L[1]+Y*h,L[2]+Y*h)}}i.addGroup(U,r.length/3-U,0)})(),(function(){let U=r.length/3,R=0;pe(X,R),R+=X.length;for(let L=0,S=O.length;L<S;L++){let P=O[L];pe(P,R),R+=P.length}i.addGroup(U,r.length/3-U,1)})()}this.setAttribute("position",new be(r,3)),this.setAttribute("uv",new be(s,2)),this.computeVertexNormals()}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}toJSON(){let e=super.toJSON();return(function(t,i,r){if(r.shapes=[],Array.isArray(t))for(let s=0,a=t.length;s<a;s++){let o=t[s];r.shapes.push(o.uuid)}else r.shapes.push(t.uuid);return r.options=Object.assign({},i),i.extrudePath!==void 0&&(r.options.extrudePath=i.extrudePath.toJSON()),r})(this.parameters.shapes,this.parameters.options,e)}static fromJSON(e,t){let i=[];for(let s=0,a=e.shapes.length;s<a;s++){let o=t[e.shapes[s]];i.push(o)}let r=e.options.extrudePath;return r!==void 0&&(e.options.extrudePath=new Ya[r.type]().fromJSON(r)),new n(i,e.options)}},F0={generateTopUV:function(n,e,t,i,r){let s=e[3*t],a=e[3*t+1],o=e[3*i],l=e[3*i+1],c=e[3*r],h=e[3*r+1];return[new ne(s,a),new ne(o,l),new ne(c,h)]},generateSideWallUV:function(n,e,t,i,r,s){let a=e[3*t],o=e[3*t+1],l=e[3*t+2],c=e[3*i],h=e[3*i+1],d=e[3*i+2],u=e[3*r],p=e[3*r+1],m=e[3*r+2],g=e[3*s],f=e[3*s+1],v=e[3*s+2];return Math.abs(o-h)<Math.abs(a-c)?[new ne(a,1-l),new ne(c,1-d),new ne(u,1-m),new ne(g,1-v)]:[new ne(o,1-l),new ne(h,1-d),new ne(p,1-m),new ne(f,1-v)]}},gs=class n extends Di{constructor(e=1,t=0){let i=(1+Math.sqrt(5))/2;super([-1,i,0,1,i,0,-1,-i,0,1,-i,0,0,-1,i,0,1,i,0,-1,-i,0,1,-i,i,0,-1,i,0,1,-i,0,-1,-i,0,1],[0,11,5,0,5,1,0,1,7,0,7,10,0,10,11,1,5,9,5,11,4,11,10,2,10,7,6,7,1,8,3,9,4,3,4,2,3,2,6,3,6,8,3,8,9,4,9,5,2,4,11,6,2,10,8,6,7,9,8,1],e,t),this.type="IcosahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new n(e.radius,e.detail)}},Uc=class n extends Di{constructor(e=1,t=0){super([1,0,0,-1,0,0,0,1,0,0,-1,0,0,0,1,0,0,-1],[0,2,4,0,4,3,0,3,5,0,5,2,1,2,5,1,5,3,1,3,4,1,4,2],e,t),this.type="OctahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new n(e.radius,e.detail)}},rn=class n extends We{constructor(e=.5,t=1,i=32,r=1,s=0,a=2*Math.PI){super(),this.type="RingGeometry",this.parameters={innerRadius:e,outerRadius:t,thetaSegments:i,phiSegments:r,thetaStart:s,thetaLength:a},i=Math.max(3,i);let o=[],l=[],c=[],h=[],d=e,u=(t-e)/(r=Math.max(1,r)),p=new b,m=new ne;for(let g=0;g<=r;g++){for(let f=0;f<=i;f++){let v=s+f/i*a;p.x=d*Math.cos(v),p.y=d*Math.sin(v),l.push(p.x,p.y,p.z),c.push(0,0,1),m.x=(p.x/t+1)/2,m.y=(p.y/t+1)/2,h.push(m.x,m.y)}d+=u}for(let g=0;g<r;g++){let f=g*(i+1);for(let v=0;v<i;v++){let y=v+f,x=y,_=y+i+1,M=y+i+2,T=y+1;o.push(x,_,T),o.push(_,M,T)}}this.setIndex(o),this.setAttribute("position",new be(l,3)),this.setAttribute("normal",new be(c,3)),this.setAttribute("uv",new be(h,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.innerRadius,e.outerRadius,e.thetaSegments,e.phiSegments,e.thetaStart,e.thetaLength)}},Dc=class n extends We{constructor(e=new Ka([new ne(0,.5),new ne(-.5,-.5),new ne(.5,-.5)]),t=12){super(),this.type="ShapeGeometry",this.parameters={shapes:e,curveSegments:t};let i=[],r=[],s=[],a=[],o=0,l=0;if(Array.isArray(e)===!1)c(e);else for(let h=0;h<e.length;h++)c(e[h]),this.addGroup(o,l,h),o+=l,l=0;function c(h){let d=r.length/3,u=h.extractPoints(t),p=u.shape,m=u.holes;oi.isClockWise(p)===!1&&(p=p.reverse());for(let f=0,v=m.length;f<v;f++){let y=m[f];oi.isClockWise(y)===!0&&(m[f]=y.reverse())}let g=oi.triangulateShape(p,m);for(let f=0,v=m.length;f<v;f++){let y=m[f];p=p.concat(y)}for(let f=0,v=p.length;f<v;f++){let y=p[f];r.push(y.x,y.y,0),s.push(0,0,1),a.push(y.x,y.y)}for(let f=0,v=g.length;f<v;f++){let y=g[f],x=y[0]+d,_=y[1]+d,M=y[2]+d;i.push(x,_,M),l+=3}}this.setIndex(i),this.setAttribute("position",new be(r,3)),this.setAttribute("normal",new be(s,3)),this.setAttribute("uv",new be(a,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}toJSON(){let e=super.toJSON();return(function(t,i){if(i.shapes=[],Array.isArray(t))for(let r=0,s=t.length;r<s;r++){let a=t[r];i.shapes.push(a.uuid)}else i.shapes.push(t.uuid);return i})(this.parameters.shapes,e)}static fromJSON(e,t){let i=[];for(let r=0,s=e.shapes.length;r<s;r++){let a=t[e.shapes[r]];i.push(a)}return new n(i,e.curveSegments)}},Wt=class n extends We{constructor(e=1,t=32,i=16,r=0,s=2*Math.PI,a=0,o=Math.PI){super(),this.type="SphereGeometry",this.parameters={radius:e,widthSegments:t,heightSegments:i,phiStart:r,phiLength:s,thetaStart:a,thetaLength:o},t=Math.max(3,Math.floor(t)),i=Math.max(2,Math.floor(i));let l=Math.min(a+o,Math.PI),c=0,h=[],d=new b,u=new b,p=[],m=[],g=[],f=[];for(let v=0;v<=i;v++){let y=[],x=v/i,_=0;v===0&&a===0?_=.5/t:v===i&&l===Math.PI&&(_=-.5/t);for(let M=0;M<=t;M++){let T=M/t;d.x=-e*Math.cos(r+T*s)*Math.sin(a+x*o),d.y=e*Math.cos(a+x*o),d.z=e*Math.sin(r+T*s)*Math.sin(a+x*o),m.push(d.x,d.y,d.z),u.copy(d).normalize(),g.push(u.x,u.y,u.z),f.push(T+_,1-x),y.push(c++)}h.push(y)}for(let v=0;v<i;v++)for(let y=0;y<t;y++){let x=h[v][y+1],_=h[v][y],M=h[v+1][y],T=h[v+1][y+1];(v!==0||a>0)&&p.push(x,_,T),(v!==i-1||l<Math.PI)&&p.push(_,M,T)}this.setIndex(p),this.setAttribute("position",new be(m,3)),this.setAttribute("normal",new be(g,3)),this.setAttribute("uv",new be(f,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.radius,e.widthSegments,e.heightSegments,e.phiStart,e.phiLength,e.thetaStart,e.thetaLength)}},Nc=class n extends Di{constructor(e=1,t=0){super([1,1,1,-1,-1,1,-1,1,-1,1,-1,-1],[2,1,0,0,3,2,1,3,0,2,3,1],e,t),this.type="TetrahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new n(e.radius,e.detail)}},vs=class n extends We{constructor(e=1,t=.4,i=12,r=48,s=2*Math.PI){super(),this.type="TorusGeometry",this.parameters={radius:e,tube:t,radialSegments:i,tubularSegments:r,arc:s},i=Math.floor(i),r=Math.floor(r);let a=[],o=[],l=[],c=[],h=new b,d=new b,u=new b;for(let p=0;p<=i;p++)for(let m=0;m<=r;m++){let g=m/r*s,f=p/i*Math.PI*2;d.x=(e+t*Math.cos(f))*Math.cos(g),d.y=(e+t*Math.cos(f))*Math.sin(g),d.z=t*Math.sin(f),o.push(d.x,d.y,d.z),h.x=e*Math.cos(g),h.y=e*Math.sin(g),u.subVectors(d,h).normalize(),l.push(u.x,u.y,u.z),c.push(m/r),c.push(p/i)}for(let p=1;p<=i;p++)for(let m=1;m<=r;m++){let g=(r+1)*p+m-1,f=(r+1)*(p-1)+m-1,v=(r+1)*(p-1)+m,y=(r+1)*p+m;a.push(g,f,y),a.push(f,v,y)}this.setIndex(a),this.setAttribute("position",new be(o,3)),this.setAttribute("normal",new be(l,3)),this.setAttribute("uv",new be(c,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.radius,e.tube,e.radialSegments,e.tubularSegments,e.arc)}},Oc=class n extends We{constructor(e=1,t=.4,i=64,r=8,s=2,a=3){super(),this.type="TorusKnotGeometry",this.parameters={radius:e,tube:t,tubularSegments:i,radialSegments:r,p:s,q:a},i=Math.floor(i),r=Math.floor(r);let o=[],l=[],c=[],h=[],d=new b,u=new b,p=new b,m=new b,g=new b,f=new b,v=new b;for(let x=0;x<=i;++x){let _=x/i*s*Math.PI*2;y(_,s,a,e,p),y(_+.01,s,a,e,m),f.subVectors(m,p),v.addVectors(m,p),g.crossVectors(f,v),v.crossVectors(g,f),g.normalize(),v.normalize();for(let M=0;M<=r;++M){let T=M/r*Math.PI*2,C=-t*Math.cos(T),I=t*Math.sin(T);d.x=p.x+(C*v.x+I*g.x),d.y=p.y+(C*v.y+I*g.y),d.z=p.z+(C*v.z+I*g.z),l.push(d.x,d.y,d.z),u.subVectors(d,p).normalize(),c.push(u.x,u.y,u.z),h.push(x/i),h.push(M/r)}}for(let x=1;x<=i;x++)for(let _=1;_<=r;_++){let M=(r+1)*(x-1)+(_-1),T=(r+1)*x+(_-1),C=(r+1)*x+_,I=(r+1)*(x-1)+_;o.push(M,T,I),o.push(T,C,I)}function y(x,_,M,T,C){let I=Math.cos(x),D=Math.sin(x),B=M/_*x,O=Math.cos(B);C.x=T*(2+O)*.5*I,C.y=T*(2+O)*D*.5,C.z=T*Math.sin(B)*.5}this.setIndex(o),this.setAttribute("position",new be(l,3)),this.setAttribute("normal",new be(c,3)),this.setAttribute("uv",new be(h,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new n(e.radius,e.tube,e.tubularSegments,e.radialSegments,e.p,e.q)}},zc=class n extends We{constructor(e=new ja(new b(-1,-1,0),new b(-1,1,0),new b(1,1,0)),t=64,i=1,r=8,s=!1){super(),this.type="TubeGeometry",this.parameters={path:e,tubularSegments:t,radius:i,radialSegments:r,closed:s};let a=e.computeFrenetFrames(t,s);this.tangents=a.tangents,this.normals=a.normals,this.binormals=a.binormals;let o=new b,l=new b,c=new ne,h=new b,d=[],u=[],p=[],m=[];function g(f){h=e.getPointAt(f/t,h);let v=a.normals[f],y=a.binormals[f];for(let x=0;x<=r;x++){let _=x/r*Math.PI*2,M=Math.sin(_),T=-Math.cos(_);l.x=T*v.x+M*y.x,l.y=T*v.y+M*y.y,l.z=T*v.z+M*y.z,l.normalize(),u.push(l.x,l.y,l.z),o.x=h.x+i*l.x,o.y=h.y+i*l.y,o.z=h.z+i*l.z,d.push(o.x,o.y,o.z)}}(function(){for(let f=0;f<t;f++)g(f);g(s===!1?t:0),(function(){for(let f=0;f<=t;f++)for(let v=0;v<=r;v++)c.x=f/t,c.y=v/r,p.push(c.x,c.y)})(),(function(){for(let f=1;f<=t;f++)for(let v=1;v<=r;v++){let y=(r+1)*(f-1)+(v-1),x=(r+1)*f+(v-1),_=(r+1)*f+v,M=(r+1)*(f-1)+v;m.push(y,x,M),m.push(x,_,M)}})()})(),this.setIndex(m),this.setAttribute("position",new be(d,3)),this.setAttribute("normal",new be(u,3)),this.setAttribute("uv",new be(p,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}toJSON(){let e=super.toJSON();return e.path=this.parameters.path.toJSON(),e}static fromJSON(e){return new n(new Ya[e.path.type]().fromJSON(e.path),e.tubularSegments,e.radius,e.radialSegments,e.closed)}},Fc=class extends We{constructor(e=null){if(super(),this.type="WireframeGeometry",this.parameters={geometry:e},e!==null){let t=[],i=new Set,r=new b,s=new b;if(e.index!==null){let a=e.attributes.position,o=e.index,l=e.groups;l.length===0&&(l=[{start:0,count:o.count,materialIndex:0}]);for(let c=0,h=l.length;c<h;++c){let d=l[c],u=d.start;for(let p=u,m=u+d.count;p<m;p+=3)for(let g=0;g<3;g++){let f=o.getX(p+g),v=o.getX(p+(g+1)%3);r.fromBufferAttribute(a,f),s.fromBufferAttribute(a,v),Od(r,s,i)===!0&&(t.push(r.x,r.y,r.z),t.push(s.x,s.y,s.z))}}}else{let a=e.attributes.position;for(let o=0,l=a.count/3;o<l;o++)for(let c=0;c<3;c++){let h=3*o+c,d=3*o+(c+1)%3;r.fromBufferAttribute(a,h),s.fromBufferAttribute(a,d),Od(r,s,i)===!0&&(t.push(r.x,r.y,r.z),t.push(s.x,s.y,s.z))}}this.setAttribute("position",new be(t,3))}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}};function Od(n,e,t){let i=`${n.x},${n.y},${n.z}-${e.x},${e.y},${e.z}`,r=`${e.x},${e.y},${e.z}-${n.x},${n.y},${n.z}`;return t.has(i)!==!0&&t.has(r)!==!0&&(t.add(i),t.add(r),!0)}var T_=Object.freeze({__proto__:null,BoxGeometry:ut,CapsuleGeometry:xn,CircleGeometry:Ac,ConeGeometry:Ui,CylinderGeometry:Zt,DodecahedronGeometry:Rc,EdgesGeometry:Cc,ExtrudeGeometry:Lc,IcosahedronGeometry:gs,LatheGeometry:$a,OctahedronGeometry:Uc,PlaneGeometry:dt,PolyhedronGeometry:Di,RingGeometry:rn,ShapeGeometry:Dc,SphereGeometry:Wt,TetrahedronGeometry:Nc,TorusGeometry:vs,TorusKnotGeometry:Oc,TubeGeometry:zc,WireframeGeometry:Fc});var Oe=class extends Pn{static get type(){return"MeshStandardMaterial"}constructor(e){super(),this.isMeshStandardMaterial=!0,this.defines={STANDARD:""},this.color=new Me(16777215),this.roughness=1,this.metalness=0,this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new Me(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=0,this.normalScale=new ne(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.roughnessMap=null,this.metalnessMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new yn,this.envMapIntensity=1,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.defines={STANDARD:""},this.color.copy(e.color),this.roughness=e.roughness,this.metalness=e.metalness,this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.emissive.copy(e.emissive),this.emissiveMap=e.emissiveMap,this.emissiveIntensity=e.emissiveIntensity,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.roughnessMap=e.roughnessMap,this.metalnessMap=e.metalnessMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.envMapIntensity=e.envMapIntensity,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.flatShading=e.flatShading,this.fog=e.fog,this}};var Za=class extends Pn{static get type(){return"MeshLambertMaterial"}constructor(e){super(),this.isMeshLambertMaterial=!0,this.color=new Me(16777215),this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new Me(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=0,this.normalScale=new ne(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new yn,this.combine=0,this.reflectivity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.emissive.copy(e.emissive),this.emissiveMap=e.emissiveMap,this.emissiveIntensity=e.emissiveIntensity,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.specularMap=e.specularMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.combine=e.combine,this.reflectivity=e.reflectivity,this.refractionRatio=e.refractionRatio,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.flatShading=e.flatShading,this.fog=e.fog,this}};function Ma(n,e,t){return!n||!t&&n.constructor===e?n:typeof e.BYTES_PER_ELEMENT=="number"?new e(n):Array.prototype.slice.call(n)}function B0(n){return ArrayBuffer.isView(n)&&!(n instanceof DataView)}var wr=class{constructor(e,t,i,r){this.parameterPositions=e,this._cachedIndex=0,this.resultBuffer=r!==void 0?r:new t.constructor(i),this.sampleValues=t,this.valueSize=i,this.settings=null,this.DefaultSettings_={}}evaluate(e){let t=this.parameterPositions,i=this._cachedIndex,r=t[i],s=t[i-1];t:{e:{let a;n:{i:if(!(e<r)){for(let o=i+2;;){if(r===void 0){if(e<s)break i;return i=t.length,this._cachedIndex=i,this.copySampleValue_(i-1)}if(i===o)break;if(s=r,r=t[++i],e<r)break e}a=t.length;break n}if(e>=s)break t;{let o=t[1];e<o&&(i=2,s=o);for(let l=i-2;;){if(s===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(i===l)break;if(r=s,s=t[--i-1],e>=s)break e}a=i,i=0}}for(;i<a;){let o=i+a>>>1;e<t[o]?a=o:i=o+1}if(r=t[i],s=t[i-1],s===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(r===void 0)return i=t.length,this._cachedIndex=i,this.copySampleValue_(i-1)}this._cachedIndex=i,this.intervalChanged_(i,s,r)}return this.interpolate_(i,s,e,r)}getSettings_(){return this.settings||this.DefaultSettings_}copySampleValue_(e){let t=this.resultBuffer,i=this.sampleValues,r=this.valueSize,s=e*r;for(let a=0;a!==r;++a)t[a]=i[s+a];return t}interpolate_(){throw new Error("call to abstract method")}intervalChanged_(){}},Bc=class extends wr{constructor(e,t,i,r){super(e,t,i,r),this._weightPrev=-0,this._offsetPrev=-0,this._weightNext=-0,this._offsetNext=-0,this.DefaultSettings_={endingStart:Iu,endingEnd:Iu}}intervalChanged_(e,t,i){let r=this.parameterPositions,s=e-2,a=e+1,o=r[s],l=r[a];if(o===void 0)switch(this.getSettings_().endingStart){case Lu:s=e,o=2*t-i;break;case Uu:s=r.length-2,o=t+r[s]-r[s+1];break;default:s=e,o=i}if(l===void 0)switch(this.getSettings_().endingEnd){case Lu:a=e,l=2*i-t;break;case Uu:a=1,l=i+r[1]-r[0];break;default:a=e-1,l=t}let c=.5*(i-t),h=this.valueSize;this._weightPrev=c/(t-o),this._weightNext=c/(l-i),this._offsetPrev=s*h,this._offsetNext=a*h}interpolate_(e,t,i,r){let s=this.resultBuffer,a=this.sampleValues,o=this.valueSize,l=e*o,c=l-o,h=this._offsetPrev,d=this._offsetNext,u=this._weightPrev,p=this._weightNext,m=(i-t)/(r-t),g=m*m,f=g*m,v=-u*f+2*u*g-u*m,y=(1+u)*f+(-1.5-2*u)*g+(-.5+u)*m+1,x=(-1-p)*f+(1.5+p)*g+.5*m,_=p*f-p*g;for(let M=0;M!==o;++M)s[M]=v*a[h+M]+y*a[c+M]+x*a[l+M]+_*a[d+M];return s}},kc=class extends wr{constructor(e,t,i,r){super(e,t,i,r)}interpolate_(e,t,i,r){let s=this.resultBuffer,a=this.sampleValues,o=this.valueSize,l=e*o,c=l-o,h=(i-t)/(r-t),d=1-h;for(let u=0;u!==o;++u)s[u]=a[c+u]*d+a[l+u]*h;return s}},Hc=class extends wr{constructor(e,t,i,r){super(e,t,i,r)}interpolate_(e){return this.copySampleValue_(e-1)}},mn=class{constructor(e,t,i,r){if(e===void 0)throw new Error("THREE.KeyframeTrack: track name is undefined");if(t===void 0||t.length===0)throw new Error("THREE.KeyframeTrack: no keyframes in track named "+e);this.name=e,this.times=Ma(t,this.TimeBufferType),this.values=Ma(i,this.ValueBufferType),this.setInterpolation(r||this.DefaultInterpolation)}static toJSON(e){let t=e.constructor,i;if(t.toJSON!==this.toJSON)i=t.toJSON(e);else{i={name:e.name,times:Ma(e.times,Array),values:Ma(e.values,Array)};let r=e.getInterpolation();r!==e.DefaultInterpolation&&(i.interpolation=r)}return i.type=e.ValueTypeName,i}InterpolantFactoryMethodDiscrete(e){return new Hc(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodLinear(e){return new kc(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodSmooth(e){return new Bc(this.times,this.values,this.getValueSize(),e)}setInterpolation(e){let t;switch(e){case Ra:t=this.InterpolantFactoryMethodDiscrete;break;case Ql:t=this.InterpolantFactoryMethodLinear;break;case ko:t=this.InterpolantFactoryMethodSmooth}if(t===void 0){let i="unsupported interpolation for "+this.ValueTypeName+" keyframe track named "+this.name;if(this.createInterpolant===void 0){if(e===this.DefaultInterpolation)throw new Error(i);this.setInterpolation(this.DefaultInterpolation)}return console.warn("THREE.KeyframeTrack:",i),this}return this.createInterpolant=t,this}getInterpolation(){switch(this.createInterpolant){case this.InterpolantFactoryMethodDiscrete:return Ra;case this.InterpolantFactoryMethodLinear:return Ql;case this.InterpolantFactoryMethodSmooth:return ko}}getValueSize(){return this.values.length/this.times.length}shift(e){if(e!==0){let t=this.times;for(let i=0,r=t.length;i!==r;++i)t[i]+=e}return this}scale(e){if(e!==1){let t=this.times;for(let i=0,r=t.length;i!==r;++i)t[i]*=e}return this}trim(e,t){let i=this.times,r=i.length,s=0,a=r-1;for(;s!==r&&i[s]<e;)++s;for(;a!==-1&&i[a]>t;)--a;if(++a,s!==0||a!==r){s>=a&&(a=Math.max(a,1),s=a-1);let o=this.getValueSize();this.times=i.slice(s,a),this.values=this.values.slice(s*o,a*o)}return this}validate(){let e=!0,t=this.getValueSize();t-Math.floor(t)!=0&&(console.error("THREE.KeyframeTrack: Invalid value size in track.",this),e=!1);let i=this.times,r=this.values,s=i.length;s===0&&(console.error("THREE.KeyframeTrack: Track is empty.",this),e=!1);let a=null;for(let o=0;o!==s;o++){let l=i[o];if(typeof l=="number"&&isNaN(l)){console.error("THREE.KeyframeTrack: Time is not a valid number.",this,o,l),e=!1;break}if(a!==null&&a>l){console.error("THREE.KeyframeTrack: Out of order keys.",this,o,l,a),e=!1;break}a=l}if(r!==void 0&&B0(r))for(let o=0,l=r.length;o!==l;++o){let c=r[o];if(isNaN(c)){console.error("THREE.KeyframeTrack: Value is not a valid number.",this,o,c),e=!1;break}}return e}optimize(){let e=this.times.slice(),t=this.values.slice(),i=this.getValueSize(),r=this.getInterpolation()===ko,s=e.length-1,a=1;for(let o=1;o<s;++o){let l=!1,c=e[o];if(c!==e[o+1]&&(o!==1||c!==e[0]))if(r)l=!0;else{let h=o*i,d=h-i,u=h+i;for(let p=0;p!==i;++p){let m=t[h+p];if(m!==t[d+p]||m!==t[u+p]){l=!0;break}}}if(l){if(o!==a){e[a]=e[o];let h=o*i,d=a*i;for(let u=0;u!==i;++u)t[d+u]=t[h+u]}++a}}if(s>0){e[a]=e[s];for(let o=s*i,l=a*i,c=0;c!==i;++c)t[l+c]=t[o+c];++a}return a!==e.length?(this.times=e.slice(0,a),this.values=t.slice(0,a*i)):(this.times=e,this.values=t),this}clone(){let e=this.times.slice(),t=this.values.slice(),i=new this.constructor(this.name,e,t);return i.createInterpolant=this.createInterpolant,i}};mn.prototype.TimeBufferType=Float32Array,mn.prototype.ValueBufferType=Float32Array,mn.prototype.DefaultInterpolation=Ql;var Ri=class extends mn{constructor(e,t,i){super(e,t,i)}};Ri.prototype.ValueTypeName="bool",Ri.prototype.ValueBufferType=Array,Ri.prototype.DefaultInterpolation=Ra,Ri.prototype.InterpolantFactoryMethodLinear=void 0,Ri.prototype.InterpolantFactoryMethodSmooth=void 0;var Gc=class extends mn{};Gc.prototype.ValueTypeName="color";var Vc=class extends mn{};Vc.prototype.ValueTypeName="number";var Wc=class extends wr{constructor(e,t,i,r){super(e,t,i,r)}interpolate_(e,t,i,r){let s=this.resultBuffer,a=this.sampleValues,o=this.valueSize,l=(i-t)/(r-t),c=e*o;for(let h=c+o;c!==h;c+=4)Vt.slerpFlat(s,0,a,c-o,a,c,l);return s}},Ja=class extends mn{InterpolantFactoryMethodLinear(e){return new Wc(this.times,this.values,this.getValueSize(),e)}};Ja.prototype.ValueTypeName="quaternion",Ja.prototype.InterpolantFactoryMethodSmooth=void 0;var Ci=class extends mn{constructor(e,t,i){super(e,t,i)}};Ci.prototype.ValueTypeName="string",Ci.prototype.ValueBufferType=Array,Ci.prototype.DefaultInterpolation=Ra,Ci.prototype.InterpolantFactoryMethodLinear=void 0,Ci.prototype.InterpolantFactoryMethodSmooth=void 0;var Xc=class extends mn{};Xc.prototype.ValueTypeName="vector";var jc=class{constructor(e,t,i){let r=this,s,a=!1,o=0,l=0,c=[];this.onStart=void 0,this.onLoad=e,this.onProgress=t,this.onError=i,this.itemStart=function(h){l++,a===!1&&r.onStart!==void 0&&r.onStart(h,o,l),a=!0},this.itemEnd=function(h){o++,r.onProgress!==void 0&&r.onProgress(h,o,l),o===l&&(a=!1,r.onLoad!==void 0&&r.onLoad())},this.itemError=function(h){r.onError!==void 0&&r.onError(h)},this.resolveURL=function(h){return s?s(h):h},this.setURLModifier=function(h){return s=h,this},this.addHandler=function(h,d){return c.push(h,d),this},this.removeHandler=function(h){let d=c.indexOf(h);return d!==-1&&c.splice(d,2),this},this.getHandler=function(h){for(let d=0,u=c.length;d<u;d+=2){let p=c[d],m=c[d+1];if(p.global&&(p.lastIndex=0),p.test(h))return m}return null}}},k0=new jc,qc=class{constructor(e){this.manager=e!==void 0?e:k0,this.crossOrigin="anonymous",this.withCredentials=!1,this.path="",this.resourcePath="",this.requestHeader={}}load(){}loadAsync(e,t){let i=this;return new Promise((function(r,s){i.load(e,r,t,s)}))}parse(){}setCrossOrigin(e){return this.crossOrigin=e,this}setWithCredentials(e){return this.withCredentials=e,this}setPath(e){return this.path=e,this}setResourcePath(e){return this.resourcePath=e,this}setRequestHeader(e){return this.requestHeader=e,this}};qc.DEFAULT_MATERIAL_NAME="__DEFAULT";var ys=class extends Pt{constructor(e,t=1){super(),this.isLight=!0,this.type="Light",this.color=new Me(e),this.intensity=t}dispose(){}copy(e,t){return super.copy(e,t),this.color.copy(e.color),this.intensity=e.intensity,this}toJSON(e){let t=super.toJSON(e);return t.object.color=this.color.getHex(),t.object.intensity=this.intensity,this.groundColor!==void 0&&(t.object.groundColor=this.groundColor.getHex()),this.distance!==void 0&&(t.object.distance=this.distance),this.angle!==void 0&&(t.object.angle=this.angle),this.decay!==void 0&&(t.object.decay=this.decay),this.penumbra!==void 0&&(t.object.penumbra=this.penumbra),this.shadow!==void 0&&(t.object.shadow=this.shadow.toJSON()),this.target!==void 0&&(t.object.target=this.target.uuid),t}},Qa=class extends ys{constructor(e,t,i){super(e,i),this.isHemisphereLight=!0,this.type="HemisphereLight",this.position.copy(Pt.DEFAULT_UP),this.updateMatrix(),this.groundColor=new Me(t)}copy(e,t){return super.copy(e,t),this.groundColor.copy(e.groundColor),this}},xl=new Ce,zd=new b,Fd=new b,eo=class{constructor(e){this.camera=e,this.intensity=1,this.bias=0,this.normalBias=0,this.radius=1,this.blurSamples=8,this.mapSize=new ne(512,512),this.map=null,this.mapPass=null,this.matrix=new Ce,this.autoUpdate=!0,this.needsUpdate=!1,this._frustum=new br,this._frameExtents=new ne(1,1),this._viewportCount=1,this._viewports=[new Ye(0,0,1,1)]}getViewportCount(){return this._viewportCount}getFrustum(){return this._frustum}updateMatrices(e){let t=this.camera,i=this.matrix;zd.setFromMatrixPosition(e.matrixWorld),t.position.copy(zd),Fd.setFromMatrixPosition(e.target.matrixWorld),t.lookAt(Fd),t.updateMatrixWorld(),xl.multiplyMatrices(t.projectionMatrix,t.matrixWorldInverse),this._frustum.setFromProjectionMatrix(xl),i.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),i.multiply(xl)}getViewport(e){return this._viewports[e]}getFrameExtents(){return this._frameExtents}dispose(){this.map&&this.map.dispose(),this.mapPass&&this.mapPass.dispose()}copy(e){return this.camera=e.camera.clone(),this.intensity=e.intensity,this.bias=e.bias,this.radius=e.radius,this.mapSize.copy(e.mapSize),this}clone(){return new this.constructor().copy(this)}toJSON(){let e={};return this.intensity!==1&&(e.intensity=this.intensity),this.bias!==0&&(e.bias=this.bias),this.normalBias!==0&&(e.normalBias=this.normalBias),this.radius!==1&&(e.radius=this.radius),this.mapSize.x===512&&this.mapSize.y===512||(e.mapSize=this.mapSize.toArray()),e.camera=this.camera.toJSON(!1).object,delete e.camera.matrix,e}};var Bd=new Ce,Qr=new b,_l=new b,Yc=class extends eo{constructor(){super(new Ut(90,1,.5,500)),this.isPointLightShadow=!0,this._frameExtents=new ne(4,2),this._viewportCount=6,this._viewports=[new Ye(2,1,1,1),new Ye(0,1,1,1),new Ye(3,1,1,1),new Ye(1,1,1,1),new Ye(3,0,1,1),new Ye(1,0,1,1)],this._cubeDirections=[new b(1,0,0),new b(-1,0,0),new b(0,0,1),new b(0,0,-1),new b(0,1,0),new b(0,-1,0)],this._cubeUps=[new b(0,1,0),new b(0,1,0),new b(0,1,0),new b(0,1,0),new b(0,0,1),new b(0,0,-1)]}updateMatrices(e,t=0){let i=this.camera,r=this.matrix,s=e.distance||i.far;s!==i.far&&(i.far=s,i.updateProjectionMatrix()),Qr.setFromMatrixPosition(e.matrixWorld),i.position.copy(Qr),_l.copy(i.position),_l.add(this._cubeDirections[t]),i.up.copy(this._cubeUps[t]),i.lookAt(_l),i.updateMatrixWorld(),r.makeTranslation(-Qr.x,-Qr.y,-Qr.z),Bd.multiplyMatrices(i.projectionMatrix,i.matrixWorldInverse),this._frustum.setFromProjectionMatrix(Bd)}},to=class extends ys{constructor(e,t,i=0,r=2){super(e,t),this.isPointLight=!0,this.type="PointLight",this.distance=i,this.decay=r,this.shadow=new Yc}get power(){return 4*this.intensity*Math.PI}set power(e){this.intensity=e/(4*Math.PI)}dispose(){this.shadow.dispose()}copy(e,t){return super.copy(e,t),this.distance=e.distance,this.decay=e.decay,this.shadow=e.shadow.clone(),this}},$c=class extends eo{constructor(){super(new Oa(-5,5,5,-5,.5,500)),this.isDirectionalLightShadow=!0}},xs=class extends ys{constructor(e,t){super(e,t),this.isDirectionalLight=!0,this.type="DirectionalLight",this.position.copy(Pt.DEFAULT_UP),this.updateMatrix(),this.target=new Pt,this.shadow=new $c}dispose(){this.shadow.dispose()}copy(e){return super.copy(e),this.target=e.target.clone(),this.shadow=e.shadow.clone(),this}};var E_=new Ce,w_=new Ce,A_=new Ce;var R_=new b,C_=new Vt,P_=new b,I_=new b;var L_=new b,U_=new Vt,D_=new b,N_=new b;var oh="\\[\\]\\.:\\/",H0=new RegExp("["+oh+"]","g"),Ml="[^"+oh+"]",G0="[^"+oh.replace("\\.","")+"]",V0=new RegExp("^"+/((?:WC+[\/:])*)/.source.replace("WC",Ml)+/(WCOD+)?/.source.replace("WCOD",G0)+/(?:\.(WC+)(?:\[(.+)\])?)?/.source.replace("WC",Ml)+/\.(WC+)(?:\[(.+)\])?/.source.replace("WC",Ml)+"$"),W0=["material","materials","bones","map"],at=class n{constructor(e,t,i){this.path=t,this.parsedPath=i||n.parseTrackName(t),this.node=n.findNode(e,this.parsedPath.nodeName),this.rootNode=e,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}static create(e,t,i){return e&&e.isAnimationObjectGroup?new n.Composite(e,t,i):new n(e,t,i)}static sanitizeNodeName(e){return e.replace(/\s/g,"_").replace(H0,"")}static parseTrackName(e){let t=V0.exec(e);if(t===null)throw new Error("PropertyBinding: Cannot parse trackName: "+e);let i={nodeName:t[2],objectName:t[3],objectIndex:t[4],propertyName:t[5],propertyIndex:t[6]},r=i.nodeName&&i.nodeName.lastIndexOf(".");if(r!==void 0&&r!==-1){let s=i.nodeName.substring(r+1);W0.indexOf(s)!==-1&&(i.nodeName=i.nodeName.substring(0,r),i.objectName=s)}if(i.propertyName===null||i.propertyName.length===0)throw new Error("PropertyBinding: can not parse propertyName from trackName: "+e);return i}static findNode(e,t){if(t===void 0||t===""||t==="."||t===-1||t===e.name||t===e.uuid)return e;if(e.skeleton){let i=e.skeleton.getBoneByName(t);if(i!==void 0)return i}if(e.children){let i=function(s){for(let a=0;a<s.length;a++){let o=s[a];if(o.name===t||o.uuid===t)return o;let l=i(o.children);if(l)return l}return null},r=i(e.children);if(r)return r}return null}_getValue_unavailable(){}_setValue_unavailable(){}_getValue_direct(e,t){e[t]=this.targetObject[this.propertyName]}_getValue_array(e,t){let i=this.resolvedProperty;for(let r=0,s=i.length;r!==s;++r)e[t++]=i[r]}_getValue_arrayElement(e,t){e[t]=this.resolvedProperty[this.propertyIndex]}_getValue_toArray(e,t){this.resolvedProperty.toArray(e,t)}_setValue_direct(e,t){this.targetObject[this.propertyName]=e[t]}_setValue_direct_setNeedsUpdate(e,t){this.targetObject[this.propertyName]=e[t],this.targetObject.needsUpdate=!0}_setValue_direct_setMatrixWorldNeedsUpdate(e,t){this.targetObject[this.propertyName]=e[t],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_array(e,t){let i=this.resolvedProperty;for(let r=0,s=i.length;r!==s;++r)i[r]=e[t++]}_setValue_array_setNeedsUpdate(e,t){let i=this.resolvedProperty;for(let r=0,s=i.length;r!==s;++r)i[r]=e[t++];this.targetObject.needsUpdate=!0}_setValue_array_setMatrixWorldNeedsUpdate(e,t){let i=this.resolvedProperty;for(let r=0,s=i.length;r!==s;++r)i[r]=e[t++];this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_arrayElement(e,t){this.resolvedProperty[this.propertyIndex]=e[t]}_setValue_arrayElement_setNeedsUpdate(e,t){this.resolvedProperty[this.propertyIndex]=e[t],this.targetObject.needsUpdate=!0}_setValue_arrayElement_setMatrixWorldNeedsUpdate(e,t){this.resolvedProperty[this.propertyIndex]=e[t],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_fromArray(e,t){this.resolvedProperty.fromArray(e,t)}_setValue_fromArray_setNeedsUpdate(e,t){this.resolvedProperty.fromArray(e,t),this.targetObject.needsUpdate=!0}_setValue_fromArray_setMatrixWorldNeedsUpdate(e,t){this.resolvedProperty.fromArray(e,t),this.targetObject.matrixWorldNeedsUpdate=!0}_getValue_unbound(e,t){this.bind(),this.getValue(e,t)}_setValue_unbound(e,t){this.bind(),this.setValue(e,t)}bind(){let e=this.node,t=this.parsedPath,i=t.objectName,r=t.propertyName,s=t.propertyIndex;if(e||(e=n.findNode(this.rootNode,t.nodeName),this.node=e),this.getValue=this._getValue_unavailable,this.setValue=this._setValue_unavailable,!e)return void console.warn("THREE.PropertyBinding: No target node found for track: "+this.path+".");if(i){let c=t.objectIndex;switch(i){case"materials":if(!e.material)return void console.error("THREE.PropertyBinding: Can not bind to material as node does not have a material.",this);if(!e.material.materials)return void console.error("THREE.PropertyBinding: Can not bind to material.materials as node.material does not have a materials array.",this);e=e.material.materials;break;case"bones":if(!e.skeleton)return void console.error("THREE.PropertyBinding: Can not bind to bones as node does not have a skeleton.",this);e=e.skeleton.bones;for(let h=0;h<e.length;h++)if(e[h].name===c){c=h;break}break;case"map":if("map"in e){e=e.map;break}if(!e.material)return void console.error("THREE.PropertyBinding: Can not bind to material as node does not have a material.",this);if(!e.material.map)return void console.error("THREE.PropertyBinding: Can not bind to material.map as node.material does not have a map.",this);e=e.material.map;break;default:if(e[i]===void 0)return void console.error("THREE.PropertyBinding: Can not bind to objectName of node undefined.",this);e=e[i]}if(c!==void 0){if(e[c]===void 0)return void console.error("THREE.PropertyBinding: Trying to bind to objectIndex of objectName, but is undefined.",this,e);e=e[c]}}let a=e[r];if(a===void 0){let c=t.nodeName;return void console.error("THREE.PropertyBinding: Trying to update property for track: "+c+"."+r+" but it wasn't found.",e)}let o=this.Versioning.None;this.targetObject=e,e.needsUpdate!==void 0?o=this.Versioning.NeedsUpdate:e.matrixWorldNeedsUpdate!==void 0&&(o=this.Versioning.MatrixWorldNeedsUpdate);let l=this.BindingType.Direct;if(s!==void 0){if(r==="morphTargetInfluences"){if(!e.geometry)return void console.error("THREE.PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.",this);if(!e.geometry.morphAttributes)return void console.error("THREE.PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.morphAttributes.",this);e.morphTargetDictionary[s]!==void 0&&(s=e.morphTargetDictionary[s])}l=this.BindingType.ArrayElement,this.resolvedProperty=a,this.propertyIndex=s}else a.fromArray!==void 0&&a.toArray!==void 0?(l=this.BindingType.HasFromToArray,this.resolvedProperty=a):Array.isArray(a)?(l=this.BindingType.EntireArray,this.resolvedProperty=a):this.propertyName=r;this.getValue=this.GetterByBindingType[l],this.setValue=this.SetterByBindingTypeAndVersioning[l][o]}unbind(){this.node=null,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}};at.Composite=class{constructor(n,e,t){let i=t||at.parseTrackName(e);this._targetGroup=n,this._bindings=n.subscribe_(e,i)}getValue(n,e){this.bind();let t=this._targetGroup.nCachedObjects_,i=this._bindings[t];i!==void 0&&i.getValue(n,e)}setValue(n,e){let t=this._bindings;for(let i=this._targetGroup.nCachedObjects_,r=t.length;i!==r;++i)t[i].setValue(n,e)}bind(){let n=this._bindings;for(let e=this._targetGroup.nCachedObjects_,t=n.length;e!==t;++e)n[e].bind()}unbind(){let n=this._bindings;for(let e=this._targetGroup.nCachedObjects_,t=n.length;e!==t;++e)n[e].unbind()}},at.prototype.BindingType={Direct:0,EntireArray:1,ArrayElement:2,HasFromToArray:3},at.prototype.Versioning={None:0,NeedsUpdate:1,MatrixWorldNeedsUpdate:2},at.prototype.GetterByBindingType=[at.prototype._getValue_direct,at.prototype._getValue_array,at.prototype._getValue_arrayElement,at.prototype._getValue_toArray],at.prototype.SetterByBindingTypeAndVersioning=[[at.prototype._setValue_direct,at.prototype._setValue_direct_setNeedsUpdate,at.prototype._setValue_direct_setMatrixWorldNeedsUpdate],[at.prototype._setValue_array,at.prototype._setValue_array_setNeedsUpdate,at.prototype._setValue_array_setMatrixWorldNeedsUpdate],[at.prototype._setValue_arrayElement,at.prototype._setValue_arrayElement_setNeedsUpdate,at.prototype._setValue_arrayElement_setMatrixWorldNeedsUpdate],[at.prototype._setValue_fromArray,at.prototype._setValue_fromArray_setNeedsUpdate,at.prototype._setValue_fromArray_setMatrixWorldNeedsUpdate]];var O_=new Float32Array(1);var kd=new Ce,no=class{constructor(e,t,i=0,r=1/0){this.ray=new Ii(e,t),this.near=i,this.far=r,this.camera=null,this.layers=new os,this.params={Mesh:{},Line:{threshold:1},LOD:{},Points:{threshold:1},Sprite:{}}}set(e,t){this.ray.set(e,t)}setFromCamera(e,t){t.isPerspectiveCamera?(this.ray.origin.setFromMatrixPosition(t.matrixWorld),this.ray.direction.set(e.x,e.y,.5).unproject(t).sub(this.ray.origin).normalize(),this.camera=t):t.isOrthographicCamera?(this.ray.origin.set(e.x,e.y,(t.near+t.far)/(t.near-t.far)).unproject(t),this.ray.direction.set(0,0,-1).transformDirection(t.matrixWorld),this.camera=t):console.error("THREE.Raycaster: Unsupported camera type: "+t.type)}setFromXRController(e){return kd.identity().extractRotation(e.matrixWorld),this.ray.origin.setFromMatrixPosition(e.matrixWorld),this.ray.direction.set(0,0,-1).applyMatrix4(kd),this}intersectObject(e,t=!0,i=[]){return Kc(e,this,i,t),i.sort(Hd),i}intersectObjects(e,t=!0,i=[]){for(let r=0,s=e.length;r<s;r++)Kc(e[r],this,i,t);return i.sort(Hd),i}};function Hd(n,e){return n.distance-e.distance}function Kc(n,e,t,i){let r=!0;if(n.layers.test(e.layers)&&n.raycast(e,t)===!1&&(r=!1),r===!0&&i===!0){let s=n.children;for(let a=0,o=s.length;a<o;a++)Kc(s[a],e,t,!0)}}var z_=new ne;var F_=new b,B_=new b;var k_=new b;var H_=new b,G_=new Ce,V_=new Ce;var W_=new b,X_=new Me,j_=new Me;var q_=new b,Y_=new b,$_=new b;var K_=new b,Z_=new ls;var J_=new gn;var Q_=new b;typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("register",{detail:{revision:"170"}})),typeof window<"u"&&(window.__THREE__?console.warn("WARNING: Multiple instances of Three.js being imported."):window.__THREE__="170");var Ms=52,dp=1,X0=.08;function fp(n){let e=n>>>0;return()=>(e=e*1664525+1013904223>>>0,e/4294967296)}function pp(n,e,t,i,r,s){let a=document.createElement("canvas");a.width=r,a.height=Math.round(r*t/e);let o=a.getContext("2d");for(let l=0;l<a.height;l++)for(let c=0;c<a.width;c++){let h=i();o.fillStyle=h>.5?`rgba(190,220,120,${(h-.5)*s})`:`rgba(10,40,10,${(.5-h)*s})`,o.fillRect(c,l,1,1)}n.imageSmoothingEnabled=!0,n.imageSmoothingQuality="high",n.drawImage(a,0,0,e,t)}function j0(n,e,t,i,r){let s=u=>u*Ms,a=fp(11);n.fillStyle="#245f2a",n.fillRect(0,0,e,t);let o=14,l=F.length/o;for(let u=0;u<o;u++)n.fillStyle=u%2?"#2e8636":"#39993f",n.fillRect(s(i+u*l),s(r),s(l)+1,s(F.width));for(let u=0;u<8;u++)n.fillStyle=u%2?"rgba(255,255,255,0.03)":"rgba(0,0,0,0.04)",n.fillRect(s(i),s(r+u*F.width/8),s(F.length),s(F.width/8)+1);pp(n,e,t,a,48,.22),pp(n,e,t,a,180,.12);for(let u=0;u<16e4;u++){let p=a()*e,m=a()*t,f=Math.floor((p/Ms-i)/l)%2?1:-1;n.strokeStyle=a()>.5?"rgba(200,240,150,0.10)":"rgba(0,30,0,0.13)",n.lineWidth=1,n.beginPath(),n.moveTo(p,m),n.lineTo(p+f*(2+a()*3),m+(a()-.5)*2),n.stroke()}let c=n.getImageData(0,0,e,t),h=c.data;for(let u=0;u<h.length;u+=4){let p=(a()-.5)*22;h[u]+=p*.45,h[u+1]+=p,h[u+2]+=p*.3}n.putImageData(c,0,0);let d=[[0,0,4.5,.22],[-F.halfLength+2.5,0,4,.36],[F.halfLength-2.5,0,4,.36],[-F.halfLength+F.penaltySpot,0,1.6,.25],[F.halfLength-F.penaltySpot,0,1.6,.25]];for(let[u,p,m,g]of d){let f=s(i+F.halfLength+u),v=s(r+F.halfWidth+p),y=n.createRadialGradient(f,v,0,f,v,s(m));y.addColorStop(0,`rgba(128,112,62,${g})`),y.addColorStop(.6,`rgba(110,110,60,${g*.45})`),y.addColorStop(1,"rgba(110,110,60,0)"),n.fillStyle=y,n.fillRect(f-s(m),v-s(m),s(m*2),s(m*2))}}function q0(n,e,t){let i=c=>c*Ms,r=c=>i(e+F.halfLength+c),s=c=>i(t+F.halfWidth+c),a=F.halfLength,o=F.halfWidth,l=()=>{n.strokeRect(r(-a),s(-o),i(F.length),i(F.width)),n.beginPath(),n.moveTo(r(0),s(-o)),n.lineTo(r(0),s(o)),n.stroke(),n.beginPath(),n.arc(r(0),s(0),i(F.centreRadius),0,Math.PI*2),n.stroke(),n.beginPath(),n.arc(r(0),s(0),i(.3),0,Math.PI*2),n.fill();for(let c of[-1,1]){let h=c*a,d=(f,v)=>{let y=c<0?r(h):r(h-f);n.strokeRect(y,s(-v/2),i(f),i(v))};d(F.penaltyDepth,F.penaltyWidth),d(F.goalAreaDepth,F.goalAreaWidth);let u=h-c*F.penaltySpot;n.beginPath(),n.arc(r(u),s(0),i(.26),0,Math.PI*2),n.fill();let p=7.2,m=F.penaltyDepth-F.penaltySpot,g=Math.acos(m/p);n.beginPath(),c<0?n.arc(r(u),s(0),i(p),-g,g):n.arc(r(u),s(0),i(p),Math.PI-g,Math.PI+g),n.stroke();for(let f of[-1,1]){n.beginPath();let v=c<0?f<0?0:-Math.PI/2:f<0?Math.PI/2:Math.PI;n.arc(r(h),s(f*o),i(1),v,v+Math.PI/2),n.stroke(),n.beginPath(),n.moveTo(r(h-c*7.5),s(f*o)),n.lineTo(r(h-c*7.5),s(f*(o+.5))),n.stroke()}}};n.strokeStyle="rgba(240,250,236,0.22)",n.fillStyle="rgba(240,250,236,0.22)",n.lineWidth=i(F.lineWidth)+3,l(),n.strokeStyle="rgba(250,253,248,0.96)",n.fillStyle="rgba(250,253,248,0.96)",n.lineWidth=i(F.lineWidth),l()}function Y0(){let e=document.createElement("canvas");e.width=e.height=256;let t=e.getContext("2d");t.fillStyle="#808080",t.fillRect(0,0,256,256);let i=fp(5);for(let s=0;s<9e3;s++){let a=i()*256,o=i()*256,l=Math.floor(70+i()*120);t.strokeStyle=`rgb(${l},${l},${l})`,t.lineWidth=1+i(),t.beginPath(),t.moveTo(a,o),t.lineTo(a+(i()-.5)*3,o+2+i()*4),t.stroke()}let r=new pt(e);return r.wrapS=r.wrapT=Xn,r}function mp(n,e){let t=F.length+F.runoff*2,i=F.width+F.runoff*2,r=document.createElement("canvas");r.width=Math.round(t*Ms),r.height=Math.round(i*Ms);let s=r.getContext("2d",{willReadFrequently:!0});j0(s,r.width,r.height,F.runoff,F.runoff),q0(s,F.runoff,F.runoff);let a=new pt(r);a.colorSpace=qe,a.anisotropy=e.capabilities.getMaxAnisotropy();let o=Y0();o.repeat.set(t/1.4,i/1.4),o.anisotropy=e.capabilities.getMaxAnisotropy();let l=new oe(new dt(t,i),new Oe({map:a,bumpMap:o,bumpScale:1.2,roughness:.88,metalness:0}));l.rotation.x=-Math.PI/2,l.receiveShadow=!0,n.add(l);let c=new oe(new dt(t+40,i+40),new Oe({color:1911334,roughness:1}));c.rotation.x=-Math.PI/2,c.position.y=-.02,c.receiveShadow=!0,n.add(c);let h=[-1,1].map(u=>K0(n,u,e)),d=J0(n);return{ground:l,goals:h,flags:d}}function $0(n){let e=document.createElement("canvas");e.width=e.height=64;let t=e.getContext("2d");t.clearRect(0,0,64,64),t.strokeStyle="rgba(255,255,255,1)",t.lineWidth=7,t.beginPath(),t.moveTo(0,3.5),t.lineTo(64,3.5),t.moveTo(3.5,0),t.lineTo(3.5,64),t.stroke(),t.fillStyle="#ffffff",t.fillRect(0,0,10,10);let i=new pt(e);return i.wrapS=i.wrapT=Xn,i.anisotropy=n.capabilities.getMaxAnisotropy(),i}function lh(n,e,t,i,r,s,a){let o=new We,l=[],c=[],h=[],d=n.distanceTo(e),u=n.distanceTo(t);for(let p=0;p<=s;p++)for(let m=0;m<=r;m++){let g=m/r,f=p/s,v=n.clone().lerp(e,g),y=t.clone().lerp(i,g),x=v.lerp(y,f);l.push(x.x,x.y,x.z),c.push(g*d/a,f*u/a)}for(let p=0;p<s;p++)for(let m=0;m<r;m++){let g=p*(r+1)+m,f=g+1,v=g+r+1,y=v+1;h.push(g,f,y,g,y,v)}return o.setAttribute("position",new be(l,3)),o.setAttribute("uv",new be(c,2)),o.setIndex(h),o.computeVertexNormals(),o}function Oi(n,e,t,i){let r=n.distanceTo(e),s=new oe(new Zt(t,t,r,16),i);return s.position.copy(n).add(e).multiplyScalar(.5),s.quaternion.setFromUnitVectors(new b(0,1,0),e.clone().sub(n).normalize()),s.castShadow=!0,s}function K0(n,e,t){let i=new rt,r=e*F.halfLength,s=F.goalWidth/2,a=F.goalHeight,o=F.goalDepth,l=r+e*dp,c=a-X0,h=r+e*o,d=(M,T,C)=>new b(M,T,C),u=new Oe({color:16777215,roughness:.25,metalness:.15,emissive:2763306}),p=new Oe({color:14278115,roughness:.4,metalness:.5});for(let M of[-1,1]){i.add(Oi(d(r,0,M*s),d(r,a,M*s),.062,u));let T=new oe(new Wt(.062,16,10),u);T.position.set(r,a,M*s),i.add(T),i.add(Oi(d(r,a-.04,M*s),d(l,c,M*s),.03,p)),i.add(Oi(d(l,c,M*s),d(h,.03,M*s),.03,p)),i.add(Oi(d(r,.03,M*s),d(h,.03,M*s),.025,p))}i.add(Oi(d(r,a,-s),d(r,a,s),.062,u)),i.add(Oi(d(l,c,-s),d(l,c,s),.028,p)),i.add(Oi(d(h,.03,-s),d(h,.03,s),.028,p));let m=$0(t),g=new Oe({map:m,alphaMap:m,alphaTest:.35,side:In,color:16054271,emissive:3159100,roughness:.7});g.alphaToCoverage=!0;let f=.13,v=new oe(lh(d(r,a,-s),d(r,a,s),d(l,c,-s),d(l,c,s),6,2,f),g);i.add(v);let y=lh(d(h,.03,-s),d(h,.03,s),d(l,c,-s),d(l,c,s),30,12,f),x=new oe(y,g);i.add(x);for(let M of[-1,1]){let T=new oe(lh(d(r,.03,M*s),d(h,.03,M*s),d(r,a,M*s),d(l,c,M*s),8,8,f),g);i.add(T)}n.add(i);let _=new b(e*c,o-dp,0).normalize();return{side:e,group:i,backNet:x,base:y.attributes.position.array.slice(),line:r,outward:_}}function gp(n,e){for(let t of n){let i=e.netHit&&e.netHit.side===t.side?e.netHit:null;if(!i&&!t.dirty)continue;t.dirty=!!i;let r=t.backNet.geometry.attributes.position,s=r.array,a=i?i.age:9,o=i?Math.exp(-a*2.2)*Math.cos(a*9):0,l=i?Math.min(1.1,i.power*.055)*o:0,c=t.outward;for(let h=0;h<s.length;h+=3){let d=t.base[h],u=t.base[h+1],p=t.base[h+2],m=i?(p-i.z)**2+(u-i.y)**2:0,g=l*Math.exp(-m/1.1);s[h]=d+c.x*g,s[h+1]=u+c.y*g,s[h+2]=p}r.needsUpdate=!0,t.backNet.geometry.computeVertexNormals()}}function Z0(){let n=document.createElement("canvas");n.width=32,n.height=24;let e=n.getContext("2d");for(let i=0;i<3;i++)for(let r=0;r<4;r++)e.fillStyle=(r+i)%2?"#ffd23f":"#ff5a1f",e.fillRect(r*8,i*8,8,8);let t=new pt(n);return t.colorSpace=qe,t.magFilter=Kt,t}function J0(n){let e=[],t=new Oe({color:16119285,roughness:.4}),i=new Oe({map:Z0(),side:In,roughness:.6});for(let r of[-1,1])for(let s of[-1,1]){let a=new oe(new Zt(.025,.03,1.6,8),t);a.position.set(r*F.halfLength,.8,s*F.halfWidth),a.castShadow=!0,n.add(a);let o=new oe(new dt(.45,.32,4,1),i);o.position.set(r*F.halfLength+.23,1.44,s*F.halfWidth),n.add(o),e.push(o)}return e}var zi=F.runoff+3.2,Q0=!1;function ev(n){let e=new Wt(400,32,16),t=new Dt({side:Zc,depthWrite:!1,uniforms:{},vertexShader:"varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",fragmentShader:`varying vec3 vDir;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      void main(){
        float h = clamp(vDir.y, -0.1, 1.0);
        vec3 horizon = vec3(0.98, 0.52, 0.30);
        vec3 mid = vec3(0.32, 0.22, 0.48);
        vec3 top = vec3(0.04, 0.07, 0.18);
        vec3 c = mix(horizon, mid, smoothstep(0.0, 0.16, h));
        c = mix(c, top, smoothstep(0.14, 0.6, h));
        vec3 cell = floor(vDir * 260.0);
        float star = step(0.9965, hash(cell)) * smoothstep(0.25, 0.6, h);
        c += vec3(star) * 0.8;
        gl_FragColor = vec4(c, 1.0);
      }`});n.add(new oe(e,t))}function tv(n,e,t,i,r,s,a,o,l=!0){let c=new rt,h=12;for(let g=0;g<h;g++){let f=new oe(new ut(e,i/h,t/h+.02),g%2?o:a);f.position.set(0,(g+.5)*(i/h),(g+.5)*(t/h)),f.receiveShadow=!0,c.add(f)}let d=new oe(new ut(e,i+(l?6:1),1),a);if(d.position.set(0,(i+(l?6:1))/2,t+.5),c.add(d),!l)return c.rotation.y=r,c.position.copy(s),n.add(c),c;let u=new oe(new ut(e+2,.6,t*.75),new Oe({color:1712176,roughness:.7,metalness:.4}));u.position.set(0,i+6,t*.62),u.rotation.x=-.08,c.add(u);let p=new oe(new ut(e-4,2.2,.1),new Oe({color:1778483,emissive:16767392,emissiveIntensity:.55,roughness:.15,metalness:.6}));p.position.set(0,i+2.4,t-.02),c.add(p);for(let g=-e/2+4;g<e/2-3;g+=4){let f=new oe(new ut(.25,2.4,.2),a);f.position.set(g,i+2.4,t-.05),c.add(f)}let m=new oe(new ut(e,.25,.25),new nt({color:16774358}));return m.position.set(0,i+5.6,t*.27),c.add(m),c.rotation.y=r,c.position.copy(s),n.add(c),c}function vp(n,e){let t=document.createElement("canvas");t.width=2048,t.height=64;let i=t.getContext("2d"),r=i.createLinearGradient(0,0,0,64);r.addColorStop(0,"#0b1020"),r.addColorStop(1,"#151d38"),i.fillStyle=r,i.fillRect(0,0,2048,64),i.font='bold 40px "Trebuchet MS", Arial, sans-serif',i.textBaseline="middle";let s=e?["GOAL","GOAL","GOAL","GOAL"]:["FLOODLIGHT DERBY",n[0].name.toUpperCase(),"HARBOUR CUP",n[1].name.toUpperCase()],a=24,o=0;for(;a<2048;){let c=s[o%s.length];i.fillStyle=e?o%2?"#ffffff":"#ffd23f":o%4===1?n[0].shirt:o%4===3?n[1].shirt:"#f4f1e6",i.fillText(c,a,34),a+=i.measureText(c).width+46,i.fillStyle="#ffd23f",i.fillRect(a-30,28,12,12),o++}let l=new pt(t);return l.colorSpace=qe,l.wrapS=Xn,l}function nv(n,e){let t=vp(e,!1),i=vp(e,!0),r=new nt({map:t}),s=[],a=.9,o=[{len:F.length+6,x:0,z:-(F.halfWidth+3.2),ry:0,rep:3},{len:F.length+6,x:0,z:F.halfWidth+3.2,ry:Math.PI,rep:3},{len:F.width+4,x:-(F.halfLength+3.6),z:0,ry:Math.PI/2,rep:2},{len:F.width+4,x:F.halfLength+3.6,z:0,ry:-Math.PI/2,rep:2}];for(let l of o){let c=r.clone();c.map=t.clone(),c.map.needsUpdate=!0,c.map.repeat.set(l.rep,1);let h=new oe(new ut(l.len,a,.15),c);h.position.set(l.x,a/2,l.z),h.rotation.y=l.ry,n.add(h),s.push(h)}return{boards:s,normal:t,flash:i}}function iv(n){let e=[],t=new Oe({color:9081766,roughness:.5,metalness:.6}),i=new nt({color:16776168}),r=(()=>{let s=document.createElement("canvas");s.width=s.height=128;let a=s.getContext("2d"),o=a.createRadialGradient(64,64,0,64,64,64);return o.addColorStop(0,"rgba(255,250,230,1)"),o.addColorStop(.25,"rgba(255,236,190,0.55)"),o.addColorStop(1,"rgba(255,220,160,0)"),a.fillStyle=o,a.fillRect(0,0,128,128),new pt(s)})();for(let s of[-1,1])for(let a of[-1,1]){let o=s*(F.halfLength+16),l=a*(F.halfWidth+20),c=new oe(new Zt(.45,.8,38,8),t);c.position.set(o,19,l),n.add(c);let h=new rt,d=new oe(new ut(7,4,.6),t);h.add(d);for(let p=0;p<4;p++)for(let m=0;m<3;m++){let g=new oe(new ut(1.4,1,.2),i);g.position.set(-2.4+p*1.6,-1.2+m*1.2,-.4),h.add(g)}h.position.set(o,39,l),h.lookAt(0,0,0),n.add(h);let u=new Sr(new Li({map:r,color:16772300,transparent:!0,blending:io,depthWrite:!1}));u.scale.set(18,18,1),u.position.set(o*.985,38.6,l*.985),n.add(u),e.push({head:h,glow:u})}return e}function rv(n,e){for(let t of[-1,1]){let i=new Oe({color:2830658,roughness:.6,metalness:.3}),r=new oe(new ut(7,2.1,.2),i);r.position.set(t*9,1.05,F.halfWidth+6.2),n.add(r);let s=new oe(new ut(7,.12,1.8),new Oe({color:10475775,transparent:!0,opacity:.45,roughness:.1}));s.position.set(t*9,2.1,F.halfWidth+5.4),n.add(s);let a=new oe(new ut(6.5,.5,.8),new Oe({color:new Me(e[t<0?0:1].shirt),roughness:.6}));a.position.set(t*9,.4,F.halfWidth+5.6),n.add(a)}}function yp(n,e){ev(n);let t=new rt,i=new Oe({color:2830658,roughness:.95}),r=new Oe({color:2372175,roughness:.8}),s=F.length+zi*2+10,a=F.width+zi*2,o=20,l=13,c=[{len:s,ry:0,pos:new b(0,0,F.halfWidth+zi),axis:"south",rise:7,depth:11,roofed:!1},{len:s,ry:Math.PI,pos:new b(0,0,-(F.halfWidth+zi)),axis:"north"},{len:a,ry:Math.PI/2,pos:new b(F.halfLength+zi,0,0),axis:"east"},{len:a,ry:-Math.PI/2,pos:new b(-(F.halfLength+zi),0,0),axis:"west"}],h=[];for(let p of c){let m=p.depth||o,g=p.rise||l,f=tv(t,p.len,m,g,p.ry,p.pos,i,r,p.roofed!==!1);h.push({stand:f,length:p.len,depth:m,rise:g,axis:p.axis})}n.add(t);let d=nv(n,e),u=iv(n);return Q0&&rv(n,e),{group:t,seats:h,boards:d,lights:u}}function xp(n,e){let t=document.createElement("canvas");t.width=512,t.height=224;let i=new pt(t);i.colorSpace=qe;let r=new rt,s=new oe(new ut(14.6,6.6,.6),new Oe({color:1382950,roughness:.5,metalness:.5}));r.add(s);let a=new oe(new dt(14,6.1),new nt({map:i,toneMapped:!1}));a.position.z=.31,r.add(a);for(let o of[-1,1]){let l=new oe(new ut(.4,6,.4),new Oe({color:9081766,metalness:.6,roughness:.4}));l.position.set(o*5,-5.5,-.3),r.add(l)}return r.position.set(F.halfLength+zi+14,26,-20),r.rotation.y=-Math.PI/2,n.add(r),{canvas:t,texture:i,teams:e,key:""}}function _p(n,e,t,i){let r=`${e[0]}-${e[1]} ${t} ${i?1:0}`;if(r===n.key)return;n.key=r;let s=n.canvas.getContext("2d"),[a,o]=n.teams;s.fillStyle=i?"#ffd23f":"#0a0f1e",s.fillRect(0,0,512,224),s.textAlign="center",s.textBaseline="middle",i?(s.fillStyle="#0c1226",s.font='italic 900 120px "Arial Black", Arial, sans-serif',s.fillText("GOAL!",256,118)):(s.fillStyle=a.shirt,s.fillRect(0,0,256,14),s.fillStyle=o.shirt,s.fillRect(256,0,256,14),s.font='bold 40px "Trebuchet MS", Arial, sans-serif',s.fillStyle="#ffffff",s.fillText(a.display,128,52),s.fillText(o.display,384,52),s.font='bold 96px "Arial Black", Arial, sans-serif',s.fillText(`${e[0]} - ${e[1]}`,256,130),s.font='bold 34px "Trebuchet MS", Arial, sans-serif',s.fillStyle="#ffd23f",s.fillText(t,256,196)),n.texture.needsUpdate=!0}function Mp(n,e,t){for(let r of n.boards){let s=r.material.map;s.offset.x=e*.03%1}let i=t>0&&Math.floor(t*5)%2===0?"flash":"normal";if(n.state!==i){n.state=i;for(let r of n.boards){let s=r.material.map.repeat.x,o=(i==="flash"?n.flash:n.normal).clone();o.needsUpdate=!0,o.repeat.set(s,1),o.wrapS=Xn,r.material.map=o}}}var lo=null;function Fi(){return lo}function sv(n){let e=new DataView(n);if(String.fromCharCode(e.getUint8(0),e.getUint8(1),e.getUint8(2),e.getUint8(3))!=="FDP1")throw new Error("not a Floodlight Derby parts file");let i=e.getUint32(4,!0),r=8,s=new Map;for(let a=0;a<i;a++){let o=e.getUint8(r);r+=1;let l="";for(let g=0;g<o;g++)l+=String.fromCharCode(e.getUint8(r+g));r+=o;let c=e.getUint32(r,!0),h=e.getUint32(r+4,!0);r+=8;let d=new Float32Array(n.slice(r,r+c*12));r+=c*12;let u=new Float32Array(n.slice(r,r+c*12));r+=c*12;let p=new Uint16Array(n.slice(r,r+h*2));r+=h*2,r=r+3&-4;let m=new We;m.setAttribute("position",new $e(d,3)),m.setAttribute("normal",new $e(u,3)),m.setIndex(new $e(p,1)),m.computeBoundingSphere(),s.set(l,m)}return s}async function bp(n="./assets/player-parts.bin"){try{let e=await fetch(n);if(!e.ok)throw new Error(`${e.status}`);lo=sv(await e.arrayBuffer())}catch(e){console.warn("Floodlight Derby: modelled parts unavailable, using simple solids",e),lo=null}return lo}var av=`
attribute vec3 aFan;
attribute float aPart;
uniform float uTime;
uniform vec2 uExcite;
varying float vPart;
varying vec3 vFanSeed;
float fanExcite() { return mix(uExcite.x, uExcite.y, aFan.y); }
float fanJump(float excite) { return max(0.0, sin(uTime * (7.0 + aFan.z * 3.0) + aFan.x * 6.283)) * 0.6 * excite; }
`;function Sp(n,e){let t=new Za({color:16777215});return t.onBeforeCompile=i=>{i.uniforms.uTime=n.uTime,i.uniforms.uExcite=n.uExcite,i.uniforms.uScarf=n.uScarf,i.vertexShader=i.vertexShader.replace("#include <common>",`#include <common>
${av}`).replace("#include <begin_vertex>",`#include <begin_vertex>
        float excite = fanExcite();
        vPart = aPart;
        vFanSeed = aFan;
        ${e?`
        // Arms: swing up about the shoulder, higher and wilder with excitement.
        float s = sign(position.x);
        float wave = sin(uTime * (5.0 + aFan.z * 4.0) + aFan.x * 9.0);
        float raise = 0.15 + excite * (1.9 + 0.6 * wave) + step(0.93, aFan.x) * (1.2 + 0.5 * wave);
        vec2 rel = vec2(transformed.x - s * 0.24, transformed.y - 0.68);
        float a = s * raise;
        transformed.x = s * 0.24 + rel.x * cos(a) - rel.y * sin(a);
        transformed.y = 0.68 + rel.x * sin(a) + rel.y * cos(a);`:""}
        transformed.y += sin(uTime * (1.3 + aFan.z) + aFan.x * 6.283) * 0.04 + fanJump(excite);
        transformed.x += sin(uTime * 2.0 + aFan.x * 12.0) * 0.04 * (0.4 + excite);`),i.fragmentShader=i.fragmentShader.replace("#include <common>",`#include <common>
varying float vPart;
varying vec3 vFanSeed;
uniform vec3 uScarf[2];`).replace("#include <color_fragment>",`#include <color_fragment>
        vec3 skin = mix(vec3(0.94, 0.75, 0.6), vec3(0.3, 0.19, 0.12), vFanSeed.z);
        float h = fract(vFanSeed.x * 7.13);
        vec3 hair = h < 0.4 ? vec3(0.07, 0.05, 0.04) : h < 0.7 ? vec3(0.25, 0.15, 0.08) : h < 0.85 ? vec3(0.75, 0.6, 0.35) : vec3(0.5, 0.5, 0.52);
        vec3 scarf = vFanSeed.y < 0.5 ? uScarf[0] : uScarf[1];
        if (vPart > 0.5 && vPart < 1.5) diffuseColor.rgb = skin;
        else if (vPart > 1.5 && vPart < 2.5) diffuseColor.rgb = hair;
        else if (vPart > 2.5 && vPart < 3.5) diffuseColor.rgb = scarf;
        else if (vPart > 3.5) diffuseColor.rgb = mix(vec3(0.08, 0.1, 0.16), vec3(0.18, 0.2, 0.26), vFanSeed.z);`)},t}function co(n){let e=[],t=[],i=[],r=[];for(let[a,o]of n){let l=e.length/3,c=a.attributes.position.array,h=a.attributes.normal.array;for(let u=0;u<c.length;u++)e.push(c[u]),t.push(h[u]);for(let u=0;u<c.length/3;u++)i.push(o);let d=a.index.array;for(let u=0;u<d.length;u++)r.push(d[u]+l)}let s=new We;return s.setAttribute("position",new be(e,3)),s.setAttribute("normal",new be(t,3)),s.setAttribute("aPart",new be(i,1)),s.setIndex(r),s}function Tp(n,e,t,i){let r=t.map(M=>new Me(M.shirtTrim==="#ffffff"?M.socks:M.shirtTrim)),s={uTime:{value:0},uExcite:{value:new ne(0,0)},uScarf:{value:r}},a=[],o=.84;for(let M of e.seats){M.stand.updateMatrixWorld(!0);let T=12,C=Math.floor((M.length-2)/o);for(let I=0;I<T;I++)for(let D=0;D<C;D++){if(i.next()<.08)continue;let B=-M.length/2+1+D*o+(i.next()-.5)*.2,O=(I+1)*(M.rise/T),z=(I+.5)*(M.depth/T),X=new b(B,O,z).applyMatrix4(M.stand.matrixWorld),V;M.axis==="east"?V=i.next()<.9?0:1:M.axis==="west"?V=i.next()<.9?1:0:V=(X.x>0?.65:.35)>i.next()?0:1;let Y=M.stand.rotation.y+Math.PI;a.push({v:X,side:V,face:Y,stand:M})}}let l=a.length,c=Fi(),h,d;if(c&&c.get("fan_shirt"))h=co([[c.get("fan_shirt"),0],[c.get("fan_skin"),1],[c.get("fan_hair"),2],[c.get("fan_scarf"),3],[c.get("fan_legs"),4]]),d=co([[c.get("fan_arm_sleeves"),0],[c.get("fan_arm_hands"),1]]);else{let M=new xn(.21,.42,2,6);M.translate(0,.43,0);let T=new Wt(.12,8,6);T.translate(0,.9,0),h=co([[M,0],[T,1]]);let C=new xn(.05,.36,2,6);C.translate(-.24,.46,0);let I=new xn(.05,.36,2,6);I.translate(.24,.46,0),d=co([[C,0],[I,0]])}let u=new Float32Array(l*3),p=new cs(h,Sp(s,!1),l),m=new cs(d,Sp(s,!0),l),g=new Ce,f=new Vt,v=new b,y=new b(0,1,0),x=new Me;for(let M=0;M<l;M++){let T=a[M],C=.92+i.next()*.2;f.setFromAxisAngle(y,T.face),v.set(C,C,C),g.compose(T.v,f,v),p.setMatrixAt(M,g),m.setMatrixAt(M,g);let I=t[T.side].fans,D=i.next();x.set(D<.55?I[0]:D<.75?I[1]:D<.9?I[2]:I[3]),x.multiplyScalar(.78+i.next()*.3),p.setColorAt(M,x),m.setColorAt(M,x),u[M*3]=i.next(),u[M*3+1]=T.side,u[M*3+2]=i.next()}let _=new Tr(u,3);return h.setAttribute("aFan",_),d.setAttribute("aFan",_),n.add(p),n.add(m),{bodies:p,arms:m,uniforms:s,excite:[0,0],count:l,seats:a}}function Ep(n,e,t,i){for(let r=0;r<2;r++){let s=i[r]>n.excite[r]?6:.9;n.excite[r]+=(i[r]-n.excite[r])*Math.min(1,s*t)}n.uniforms.uTime.value=e,n.uniforms.uExcite.value.set(n.excite[0],n.excite[1])}function ov(n,e){let t=document.createElement("canvas");t.width=256,t.height=160;let i=t.getContext("2d");if(e===0)[n.shirt,n.shirtTrim,n.shirt].forEach((a,o)=>{i.fillStyle=a,i.fillRect(o*86,0,86,160)});else if(e===1)for(let s=0;s<8;s++)i.fillStyle=s%2?n.shirtTrim:n.shirt,i.fillRect(0,s*20,256,20);else i.fillStyle=n.shorts,i.fillRect(0,0,256,160),i.fillStyle=n.shirt,i.beginPath(),i.moveTo(0,0),i.lineTo(256,160),i.lineTo(256,110),i.lineTo(80,0),i.fill();i.fillStyle=n.shirtTrim,i.beginPath(),i.arc(128,80,34,0,Math.PI*2),i.fill(),i.fillStyle=n.shirt,i.font='bold 34px "Arial Black", Arial, sans-serif',i.textAlign="center",i.textBaseline="middle",i.fillText(n.short[0],128,82);let r=new pt(t);return r.colorSpace=qe,r}function lv(n,e){let t=new Oe({map:n,side:In,roughness:.8});return t.onBeforeCompile=i=>{i.uniforms.uTime=e.uTime,i.vertexShader=i.vertexShader.replace("#include <common>",`#include <common>
uniform float uTime;
attribute float aPhase;`).replace("#include <begin_vertex>",`#include <begin_vertex>
        float along = position.x / 1.9;
        transformed.z += sin(position.x * 3.2 - uTime * 7.0 + aPhase) * 0.22 * along;
        transformed.y -= along * along * 0.18 + sin(position.x * 2.1 - uTime * 5.0 + aPhase) * 0.06 * along;`)},t}function cv(n,e){let t=document.createElement("canvas");t.width=1024,t.height=128;let i=t.getContext("2d");i.fillStyle=e.shorts,i.fillRect(0,0,1024,128),i.fillStyle=e.shirt,i.fillRect(0,10,1024,108),i.fillStyle=e.shirtTrim,i.fillRect(0,14,1024,6),i.fillRect(0,108,1024,6),i.font='italic 900 76px "Arial Black", Arial, sans-serif',i.textAlign="center",i.textBaseline="middle",i.lineWidth=8,i.strokeStyle=e.shorts,i.strokeText(n,512,66),i.fillStyle="#ffffff",i.fillText(n,512,66);let r=new pt(t);return r.colorSpace=qe,r}function hv(n){return[0,1,2].flatMap(e=>[[n[0].chants[e],0],[n[1].chants[e],1]])}function wp(n,e,t,i,r){let s={uTime:{value:0}},a=[0,1].map(g=>[0,1,2].map(f=>ov(i[g],f))),o=new dt(1.9,1.25,12,4);o.translate(.95,-.62,0);let l=new Zt(.025,.025,3.1,5);l.translate(0,1.55,0);let c=new Oe({color:14211288,roughness:.4,metalness:.5}),h=[],d=t.seats;for(let g=0;g<46&&d.length;g++){let f=d[Math.floor(r.next()*d.length)],v=f.side,y=new rt;y.position.copy(f.v),y.position.y+=.6,y.rotation.y=f.face,y.add(new oe(l,c));let x=o.clone();x.setAttribute("aPhase",new be(new Array(x.attributes.position.count).fill(r.next()*6.28),1));let _=new oe(x,lv(a[v][Math.floor(r.next()*3)],s));_.position.y=3.05,y.add(_),n.add(y),h.push({group:y,team:v,phase:r.next()*6.28,speed:1.2+r.next()*1.2})}let u=[],p=hv(i),m=0;for(let g of e.seats){let f=g.axis==="north"||g.axis==="south"?3:1;for(let v=0;v<f;v++){let[y,x]=p[m++%p.length],_=g.axis==="south"?9:13,M=new oe(new dt(_,_/8),new Oe({map:cv(y,i[x]),roughness:.9})),T=f===1?0:(v-1)*(g.length/3.2);M.position.set(T,Math.max(.85,_/16+.1),-.06),M.rotation.y=Math.PI,g.stand.add(M),u.push(M)}}return{flags:h,banners:u,uniforms:s}}function Ap(n,e,t,i){n.uniforms.uTime.value=e;let r=Math.min(.1,Math.max(0,i));for(let s of n.flags){let a=t[s.team];s.sway=(s.sway||0)+r*s.speed*(1+a*1.2),s.group.rotation.z=Math.sin(s.sway+s.phase)*(.25+a*.3)}}var uv=["#f2c9a8","#d8a07a","#a86c48","#7b4a31","#e6b48f","#5a3725"],dv=["#1c1410","#3b2414","#6b4423","#d9b36b","#0d0d0d","#8a3b1c"],pv=new Oe({color:"#17120f",roughness:.3});function fv(n,e,t){let i=document.createElement("canvas");i.width=128,i.height=128;let r=i.getContext("2d");r.clearRect(0,0,128,128),r.font='bold 96px "Arial Black", Arial, sans-serif',r.textAlign="center",r.textBaseline="middle",r.lineWidth=10,r.strokeStyle=t,r.strokeText(String(n),64,70),r.fillStyle=e,r.fillText(String(n),64,70);let s=new pt(i);return s.colorSpace=qe,s}var Rp={hoop:"(vKitPos.y > 0.33 && vKitPos.y < 0.43) || (vKitPos.y > 0.455 && vKitPos.y < 0.475)",sash:"abs(vKitPos.x * 0.9 + (vKitPos.y - 0.36)) < 0.075",stripes:"fract((vKitPos.x + 1.0) * 8.0) < 0.42",halves:"vKitPos.x > 0.0"};function mv(n,e){let t=new Me(e.shirtTrim);return n.customProgramCacheKey=()=>`kit-${e.pattern}`,n.onBeforeCompile=i=>{i.uniforms.uTrim={value:t},i.vertexShader=i.vertexShader.replace("#include <common>",`#include <common>
varying vec3 vKitPos;`).replace("#include <begin_vertex>",`#include <begin_vertex>
vKitPos = position;`);let r=Rp[e.pattern]??Rp.hoop;i.fragmentShader=i.fragmentShader.replace("#include <common>",`#include <common>
varying vec3 vKitPos;
uniform vec3 uTrim;`).replace("#include <color_fragment>",`#include <color_fragment>
if (${r}) diffuseColor.rgb = uTrim;`)},n}function Bi(n,e,t){let i=new xn(n,e,3,8);i.translate(0,-e/2-n*.5,0);let r=new oe(i,t);return r.castShadow=!0,r}function yt(n,e,t){let i=Fi(),r=i&&i.get(n),s=r?new oe(r,e):t();return r||(s.material=e),s.castShadow=!0,s}function gv(n){let e=document.createElement("canvas");e.width=e.height=64;let t=e.getContext("2d");t.fillStyle=n.shirtTrim,t.beginPath(),t.moveTo(32,4),t.lineTo(58,14),t.lineTo(54,44),t.lineTo(32,60),t.lineTo(10,44),t.lineTo(6,14),t.closePath(),t.fill(),t.fillStyle=n.shorts,t.beginPath(),t.arc(32,30,13,0,Math.PI*2),t.fill(),t.fillStyle=n.shirt,t.beginPath(),t.arc(32,30,7,0,Math.PI*2),t.fill();let i=new pt(e);return i.colorSpace=qe,i}function ho(n,e,t,i={}){let r=!!i.cheer,s=n.isKeeper,a=s?e.keeper:e.shirt,o=new Oe({color:a,roughness:.5,metalness:.02}),l=s||r?o:mv(o.clone(),e),c=new Oe({color:e.shirtTrim,roughness:.5}),h=new Oe({color:s?"#202020":e.shorts,roughness:.55}),d=new Oe({color:s?e.keeper:e.socks,roughness:.6}),u=new Oe({color:t.pick(uv),roughness:.62}),p=new Oe({color:t.pick(dv),roughness:.85}),m=new Oe({color:t.pick(["#111111","#f5f5f5","#ff3355","#33ff99","#ffd000","#3a7bff"]),roughness:.35,metalness:.1}),g=new Oe({color:"#f4f4f4",roughness:.6}),f=new Oe({color:m.color.getHex()===1118481?"#e8e8e8":"#151515",roughness:.5}),v=new rt,y=new rt;v.add(y);let x=new rt;x.position.y=.98,y.add(x),x.add(yt("shorts",r?c:h,()=>{let O=new oe(new xn(.2,.12,3,10));return O.scale.set(1.2,1,.85),O})),r&&x.add(yt("skirt",o,()=>new oe(new Ui(.34,.3,16,1,!0))));let _=new rt;_.position.y=.12,x.add(_),_.add(yt("torso",l,()=>{let O=new oe(new xn(.235,.36,4,12));return O.scale.set(1.22,1,.82),O.position.y=.3,O}));let M=new oe(new vs(.1,.022,6,16),c);if(M.rotation.x=Math.PI/2,M.position.y=.64,_.add(M),!r){let O=new oe(new dt(.32,.32),new nt({map:fv(n.number,s?"#111111":e.shirtTrim,s?e.keeper:"#111111"),transparent:!0}));O.position.set(0,.34,-.168),O.rotation.y=Math.PI,_.add(O);let z=new oe(new dt(.09,.09),new nt({map:gv(e),transparent:!0}));z.position.set(.11,.45,.158),_.add(z)}let T=yt("neck",u,()=>new oe(new Zt(.07,.08,.12,8)));T.position.y=.68,_.add(T);let C=new rt;C.position.y=.84,_.add(C),C.add(yt("head",u,()=>new oe(new Wt(.15,14,12)))),Fi()&&(C.add(yt("eyes",pv,()=>new oe)),C.add(yt("brows",p,()=>new oe)));let I=r?"hair_bun":t.pick(["hair_short","hair_short","hair_afro","hair_short","hair_bun"]);C.add(yt(I,p,()=>{let O=new oe(new Wt(.158,14,8,0,Math.PI*2,0,Math.PI*.55));return O.position.y=.02,O}));let D=[];for(let O of[-1,1]){let z=new rt;z.position.set(O*.31,.52,0),_.add(z),z.add(yt("arm_sleeve",o,()=>Bi(.08,.14,o))),Fi()&&!s&&z.add(yt("cuff",c,()=>new oe)),z.add(yt("arm_skin",s?o:u,()=>Bi(.065,.2,u)));let X=new rt;if(X.position.y=-.36,z.add(X),X.add(yt("forearm",s?o:u,()=>Bi(.06,.26,u))),s&&X.add(yt("glove",g,()=>Bi(.07,.1,g))),r){let V=yt("pompom",c,()=>new oe(new gs(.11,1)));V.position.y=-.42,X.add(V)}D.push({shoulder:z,elbow:X,side:O})}let B=[];for(let O of[-1,1]){let z=new rt;z.position.set(O*.13,-.02,0),x.add(z),r||z.add(yt("thigh_shorts",h,()=>Bi(.1,.16,h))),z.add(yt("thigh_skin",u,()=>Bi(.085,.22,u)));let X=new rt;X.position.y=-.46,z.add(X),X.add(yt("shin_sock",r?c:d,()=>Bi(.075,.3,d))),Fi()&&(X.add(yt("sock_band",r?o:c,()=>new oe)),X.add(yt("sole",f,()=>new oe))),X.add(yt("boot",r?c:m,()=>{let V=new oe(new ut(.13,.09,.27));return V.position.set(0,-.47,.06),V})),B.push({hip:z,knee:X,side:O})}return v.userData.rig={body:y,hips:x,torso:_,head:C,arms:D,legs:B},v}var ch=.98;function hh(n,e,t){n.body.rotation.set(e,0,0),n.body.position.set(0,ch-ch*Math.cos(e)+t,-ch*Math.sin(e))}function vv(n,e){let t=e.stateTime;if(e.state==="bicycle"){let s=Math.min(1,t/.45),a=Math.sin(Math.min(1,t/.9)*Math.PI)*1;hh(n,-2.5*s,a);let o=Math.min(1,t/.3);n.legs[1].hip.rotation.set(-2.4*o,0,0),n.legs[1].knee.rotation.set(.15,0,0),n.legs[0].hip.rotation.set(-.6-.8*(1-o),0,0),n.legs[0].knee.rotation.set(.9,0,0);for(let l of n.arms)l.shoulder.rotation.set(.4,0,l.side*1.5),l.elbow.rotation.set(-.3,0,0);return}if(e.state==="volley"){let s=Math.sin(Math.min(1,t/.4)*Math.PI);hh(n,-.45*s,.18*s),n.body.rotation.z=.5*s,n.legs[1].hip.rotation.set(-1.7*s,0,-.6*s),n.legs[1].knee.rotation.set(.2,0,0);for(let a of n.arms)a.shoulder.rotation.set(0,0,a.side*1.3);return}let i=Math.min(1,t/.25),r=Math.sin(Math.min(1,t/.6)*Math.PI)*.55;hh(n,1.45*i,r-.25*i),n.legs[0].hip.rotation.set(.3,0,0),n.legs[1].hip.rotation.set(.2,0,0);for(let s of n.arms)s.shoulder.rotation.set(.6,0,s.side*.4),s.elbow.rotation.set(-.2,0,0)}var yv=n=>n-Math.round(n/(Math.PI*2))*Math.PI*2,xv=n=>n*n*(3-2*n);function _v(n){if(!n.joints){n.joints=[n.body.position,n.body.rotation,n.torso.rotation,n.head.rotation];for(let e of n.arms)n.joints.push(e.shoulder.rotation,e.elbow.rotation);for(let e of n.legs)n.joints.push(e.hip.rotation,e.knee.rotation)}return n.joints}function Mv(n,e){return n.state+(n.kickAnim>0?"+kick":"")+(e?"+"+e:"")+(n.celebrate>0?"+cheer":"")}function bv(n,e){return/^(slide|dive|bicycle|volley|header|stumble)/.test(n)?.3:e.includes("+kick")&&!n.includes("+kick")?.07:.16}function Sv(n,e,t,i){let r=_v(n.userData.rig);e.shown||(e.shown=new Float32Array(r.length*3),e.from=new Float32Array(r.length*3)),e.key!==null&&t!==e.key&&(e.from.set(e.shown),e.dur=bv(e.key,t),e.t=0);let s=e.key===null;e.key=t,e.t+=i;let a=s||e.t>=e.dur?1:xv(e.t/e.dur),o=e.from,l=e.shown;for(let c=0;c<r.length;c++){let h=r[c],d=c*3;a<1&&(h.x=o[d]+(h.x-o[d])*a,h.y=o[d+1]+(h.y-o[d+1])*a,h.z=o[d+2]+(h.z-o[d+2])*a),l[d]=h.x,l[d+1]=h.y,l[d+2]=h.z}}function Cp(n,e,t,i=null,r=1/60){let s=n.userData.rig,a=n.userData.anim||(n.userData.anim={key:null,t:0,dur:0,yaw:0,lean:0}),o=a.key===null,l=Math.min(.1,Math.max(0,r));n.position.set(e.x,0,e.z);let c=Math.PI/2-e.facing;a.yaw=o?c:a.yaw+yv(c-a.yaw)*Math.min(1,l*16),n.rotation.set(0,a.yaw,0);let h=Math.hypot(e.vx,e.vz),d=Math.min(1,h/7),u=e.stride*Math.PI,p=Math.sin(u)*(.25+.6*d),m=d*(e.sprinting?.22:.12);a.lean=o?m:a.lean+(m-a.lean)*Math.min(1,l*8),s.body.position.set(0,Math.abs(Math.cos(u))*.07*d,0),s.body.rotation.set(.08+a.lean,0,0),s.torso.rotation.set(0,Math.sin(u)*.18*d,0),s.head.rotation.set(0,0,0);for(let g of s.legs){let f=g.side;g.hip.rotation.set(-p*f,0,0),g.knee.rotation.set(Math.max(0,Math.sin(u+(f>0?0:Math.PI))*1.1*d+.08),0,0)}for(let g of s.arms){let f=g.side;g.shoulder.rotation.set(p*f*.9,0,f*.12),g.elbow.rotation.set(-.5-d*.5,0,0)}if(e.kickAnim>0){let g=1-e.kickAnim,f=s.legs[e.kickFoot>0?1:0];f.hip.rotation.x=-1.5*Math.sin(Math.min(1,g*1.3)*Math.PI),f.knee.rotation.x=.15+g*.4,s.body.rotation.x=-.15;for(let v of s.arms)v.shoulder.rotation.z=v.side*.9}if(e.state==="lunge"&&(s.body.rotation.x=.45,s.legs[1].hip.rotation.x=-1,s.legs[1].knee.rotation.x=.1),e.state==="slide"){s.body.position.y=-.62,s.body.rotation.x=-1.05,s.legs[0].hip.rotation.x=-1.4,s.legs[0].knee.rotation.x=.1,s.legs[1].hip.rotation.x=-.8,s.legs[1].knee.rotation.x=1.3;for(let g of s.arms)g.shoulder.rotation.set(-.4,0,g.side*1.2)}if(e.state==="stumble"){let g=Math.min(1,e.stateTime/.25);s.body.rotation.x=.5*g,s.body.rotation.z=.35*g;for(let f of s.arms)f.shoulder.rotation.z=f.side*1.4}if(e.state==="dive"&&e.dive){let g=e.dive,f=Math.min(1,e.stateTime/g.duration),v=g.toZ-g.fromZ,y=Math.cos(e.facing),_=-Math.sin(e.facing),T=Math.sign(v*y+(g.toX-g.fromX)*_)||1,C=Math.min(1.1,Math.max(0,g.height-.4)),I=Math.sin(Math.min(1,f)*Math.PI*.9);s.body.rotation.set(0,0,T*1.35*Math.min(1,f*1.6)),s.body.position.set(0,C*I*.8+.2*I,0);for(let D of s.arms)D.shoulder.rotation.set(0,0,D.side*2.9),D.elbow.rotation.x=0;s.legs[0].hip.rotation.x=-.3,s.legs[1].hip.rotation.x=.2}if((e.state==="bicycle"||e.state==="volley"||e.state==="header")&&vv(s,e),e.state==="roulette"){let g=Math.min(1,e.stateTime/.5);n.rotation.y+=g*Math.PI*2,s.legs[1].hip.rotation.x=-.5,s.body.rotation.x=.15;for(let f of s.arms)f.shoulder.rotation.z=f.side*.9}if(e.state==="flick"){let g=Math.sin(Math.min(1,e.stateTime/.3)*Math.PI);s.legs[1].hip.rotation.x=.9*g,s.legs[1].knee.rotation.x=1.8*g,s.body.rotation.x=.25}if(i==="chest")for(let g of s.arms)g.shoulder.rotation.set(-1.15,0,-g.side*.35),g.elbow.rotation.set(-1.2,0,0);else if(i==="throw"){for(let g of s.arms)g.shoulder.rotation.set(-2.95,0,-g.side*.25),g.elbow.rotation.set(-.5,0,0);s.body.rotation.x=-.12}if(e.celebrate>0){let g=e.celebrate;s.body.position.y+=Math.max(0,Math.sin(t*9))*.25*(g>1?1:g);for(let f of s.arms)f.shoulder.rotation.set(-.2,0,f.side*(2.6+Math.sin(t*9)*.2)),f.elbow.rotation.x=-.2}Sv(n,a,Mv(e,i),l)}var uh=6;function Ip(n,e,t){let i=[];for(let r of e.teams){let s=Math.sign(r.dir)||1;for(let a=0;a<uh;a++){let o=a<uh/2?-1:1,l=a%(uh/2),c=o*(F.goalWidth/2+2.2+l*1.5),h=s*(F.halfLength+2.9-l*.15),d=ho({isKeeper:!1,number:0},r.def,t,{cheer:!0});d.position.set(h,0,c),d.rotation.y=s>0?-Math.PI/2:Math.PI/2,d.scale.setScalar(.92),n.add(d),i.push({model:d,team:r.index,offset:l*.35+(o>0?.15:0),x:h})}}return{dancers:i,beat:[0,0],mood:[0,0]}}var Lp=n=>{let e=Math.min(1,Math.max(0,n));return e*e*(3-2*e)},Pp=(n,e,t)=>Lp((n-e)/(t-e));function Up(n,e,t,i){let r=Math.min(.1,Math.max(0,i));for(let s=0;s<2;s++)n.mood[s]+=(t[s]-n.mood[s])*Math.min(1,r*2.5),n.beat[s]+=r*(2.2+n.mood[s]*.9);for(let s of n.dancers){let a=s.model.userData.rig,o=n.mood[s.team],l=n.beat[s.team]+s.offset*2,c=Math.sin(l*Math.PI),h=Lp(c+.5),d=Pp(o,.25,.5);a.body.position.set(0,Math.max(0,Math.sin(l*Math.PI*2))*(.05+o*.22),0),a.body.rotation.set(0,Math.sin(l*.8)*.6*Pp(o,.4,.7),0),a.torso.rotation.set(0,c*.15,0);for(let p of a.arms){let m=p.side,g=.9+o,f=g+(2.7-g)*h;p.shoulder.rotation.set(-.2+(1-h)*.5*(m>0?1:0),0,m*(f+Math.sin(l*2)*.08)),p.elbow.rotation.set(-.15,0,0)}let u=Math.max(0,Math.sin(l*Math.PI+a.legs[0].side))*d;a.legs[0].hip.rotation.set(-u*1.5,0,-.05),a.legs[1].hip.rotation.set(-Math.max(0,-c)*1.5*(.15+.85*d),0,.05),a.legs[0].knee.rotation.set(.05,0,0),a.legs[1].knee.rotation.set(.3-.25*h,0,0)}}var qn=700;function Np(n){let e=new We,t=new Float32Array(qn*3),i=new Float32Array(qn*3),r=new Float32Array(qn),s=new Float32Array(qn);e.setAttribute("position",new $e(t,3)),e.setAttribute("color",new $e(i,3)),e.setAttribute("size",new $e(r,1)),e.setAttribute("alpha",new $e(s,1));let a=new Dt({transparent:!0,depthWrite:!1,vertexColors:!0,uniforms:{uScale:{value:600}},vertexShader:`attribute float size; attribute float alpha; varying vec3 vC; varying float vA;
      uniform float uScale;
      void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,fragmentShader:`varying vec3 vC; varying float vA;
      void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d); if (r > 0.25) discard;
        gl_FragColor = vec4(vC, vA * (1.0 - r * 3.2)); }`}),o=new Er(e,a);o.frustumCulled=!1,n.add(o);let l=new Float32Array(qn*3),c=new Float32Array(qn),h=new Float32Array(qn),d=[];for(let u=0;u<4;u++){let p=new oe(new rn(.8,1,40),new nt({color:16777215,transparent:!0,opacity:0,depthWrite:!1,side:In}));p.rotation.x=-Math.PI/2,p.visible=!1,n.add(p),d.push({ring:p,age:9})}return{points:o,pos:t,col:i,size:r,alpha:s,vel:l,life:c,maxLife:h,next:0,rings:d,timers:new Map,lastBallVy:0}}var dh=[[.32,.55,.22],[.42,.62,.28],[.5,.42,.26],[.26,.46,.18]];function ph(n,e,t,i,r,s,a,o,l,c){let h=n.next;n.next=(n.next+1)%qn,n.pos[h*3]=e,n.pos[h*3+1]=t,n.pos[h*3+2]=i,n.vel[h*3]=r,n.vel[h*3+1]=s,n.vel[h*3+2]=a,n.col[h*3]=c[0],n.col[h*3+1]=c[1],n.col[h*3+2]=c[2],n.size[h]=o,n.life[h]=l,n.maxLife[h]=l}function Tv(n,e,t){return n.glow||(n.glow=e.teams.map(i=>{let r=new Me(i.def.ring);return[r.r*1.3,r.g*1.3,r.b*1.3]})),n.glow[t.team]}function fh(n,e,t,i,r,s,a,o){for(let l=0;l<s;l++){let c=(o.next()-.5)*2.2;ph(n,e+(o.next()-.5)*.3,.08,t+(o.next()-.5)*.3,i*a*(.4+o.next())-r*c,1.5+o.next()*2.5*a/4,r*a*(.4+o.next())+i*c,.06+o.next()*.07,.5+o.next()*.5,dh[l%dh.length])}}function Dp(n,e,t,i,r){let s=n.rings.find(a=>a.age>.5)||n.rings[0];s.age=0,s.ring.position.set(e,Math.max(.05,t),i),s.ring.material.color.set(r),s.ring.visible=!0}function Op(n,e,t,i){for(let r of t)if(r.type==="shot"){let s=e.ball,a=Math.hypot(s.vx,s.vz)||1;fh(n,s.x,s.z,-s.vx/a,-s.vz/a,18,3+r.power*3,i),Dp(n,s.x,.06,s.z,r.power>.7?16765503:16777215)}else r.type==="slide"?n.timers.set(`slide${r.player.id}`,.45):r.type==="goal"&&Dp(n,e.ball.x,e.ball.y,e.ball.z,16765503)}function zp(n,e,t,i){for(let a of e.players){let o=Math.hypot(a.vx,a.vz),l=`run${a.id}`,c=(n.timers.get(l)||0)-t;if((a.sprinting&&o>6.5||a.state==="slide")&&c<=0){let h=-a.vx/(o||1),d=-a.vz/(o||1);if(a.state==="slide")fh(n,a.x,a.z,-h,-d,5,4,i);else{fh(n,a.x+h*.2,a.z+d*.2,h,d,2,1.6,i);let u=Tv(n,e,a);for(let p=0;p<3;p++)ph(n,a.x+h*(.3+p*.25),.35+i.next()*.9,a.z+d*(.3+p*.25),h*.6,.2,d*.6,.11,.32,u)}c=a.state==="slide"?.03:.06}n.timers.set(l,c)}let r=e.ball;if(n.lastBallVy<-4&&r.vy>=0&&r.y<.4)for(let a=0;a<8;a++){let o=a/8*Math.PI*2;ph(n,r.x,.08,r.z,Math.cos(o)*1.6,.8+i.next(),Math.sin(o)*1.6,.07,.45,dh[a%4])}n.lastBallVy=r.vy;for(let a=0;a<qn;a++){if(n.life[a]<=0){n.alpha[a]=0;continue}n.life[a]-=t,n.vel[a*3+1]-=9*t,n.pos[a*3]+=n.vel[a*3]*t,n.pos[a*3+1]=Math.max(.03,n.pos[a*3+1]+n.vel[a*3+1]*t),n.pos[a*3+2]+=n.vel[a*3+2]*t,n.alpha[a]=Math.max(0,n.life[a]/n.maxLife[a])*.95}let s=n.points.geometry.attributes;s.position.needsUpdate=!0,s.alpha.needsUpdate=!0,s.color.needsUpdate=!0,s.size.needsUpdate=!0;for(let a of n.rings){if(!a.ring.visible)continue;a.age+=t;let o=.6+a.age*9;a.ring.scale.set(o,o,1),a.ring.material.opacity=Math.max(0,.85-a.age*1.9),a.age>.5&&(a.ring.visible=!1)}}function Ev(){let n=document.createElement("canvas");n.width=512,n.height=256;let e=n.getContext("2d");e.fillStyle="#fbfbf7",e.fillRect(0,0,512,256);let t=["#1b2440","#ff8a1f"];for(let r=0;r<3;r++)for(let s=0;s<6;s++){let a=s*85+r%2*42+20,o=45+r*82;e.fillStyle=t[(s+r)%2],e.beginPath(),e.moveTo(a,o-26),e.quadraticCurveTo(a+30,o-4,a+22,o+24),e.quadraticCurveTo(a,o+12,a-24,o+22),e.quadraticCurveTo(a-28,o-6,a,o-26),e.fill()}e.strokeStyle="rgba(0,0,0,0.25)",e.lineWidth=2;for(let r=0;r<512;r+=64)e.beginPath(),e.moveTo(r,0),e.lineTo(r+30,256),e.stroke();let i=new pt(n);return i.colorSpace=qe,i}function wv(n,e){let t=document.createElement("canvas");t.width=t.height=64;let i=t.getContext("2d"),r=i.createRadialGradient(32,32,0,32,32,32);return r.addColorStop(0,n),r.addColorStop(1,e),i.fillStyle=r,i.fillRect(0,0,64,64),new pt(t)}function Bp(n){let e=new oe(new Wt(we.radius,24,16),new Oe({map:Ev(),roughness:.35,emissive:2236962}));e.castShadow=!0,n.add(e);let t=new oe(new dt(1,1),new nt({map:wv("rgba(0,0,0,0.65)","rgba(0,0,0,0)"),transparent:!0,depthWrite:!1}));t.rotation.x=-Math.PI/2,n.add(t);let i=16,r=new We;r.setAttribute("position",new $e(new Float32Array(i*2*3),3)),r.setAttribute("alpha",new $e(new Float32Array(i*2),1));let s=[];for(let o=0;o<i-1;o++){let l=o*2;s.push(l,l+1,l+2,l+1,l+3,l+2)}r.setIndex(s);let a=new oe(r,new Dt({transparent:!0,depthWrite:!1,blending:io,side:In,vertexShader:"attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",fragmentShader:"varying float vA; void main(){ gl_FragColor = vec4(1.0, 0.86, 0.55, vA * 0.75); }"}));return a.frustumCulled=!1,n.add(a),{mesh:e,shadow:t,trail:a,history:[],trailCount:i}}var mh=new b,Fp=new Vt;function kp(n,e,t,i){n.mesh.position.set(e.x,e.y,e.z);let r=Math.min(1.9,Math.max(1,t.position.distanceTo(n.mesh.position)/26));if(n.mesh.scale.setScalar(r),mh.set(e.rollAxisX,0,e.rollAxisZ),mh.lengthSq()>0){let u=e.roll-(n.lastRoll||0);Fp.setFromAxisAngle(mh.normalize(),u),n.mesh.quaternion.premultiply(Fp)}n.lastRoll=e.roll;let s=Math.max(0,e.y-we.radius),a=.75+s*.25;n.shadow.scale.set(a,a,1),n.shadow.position.set(e.x+s*.15,.02,e.z+s*.1),n.shadow.material.opacity=Math.max(.25,1-s*.12);let o=Math.hypot(e.vx,e.vy,e.vz),l=n.history;l.unshift({x:e.x,y:e.y,z:e.z,s:o}),l.length>n.trailCount&&(l.length=n.trailCount);let c=n.trail.geometry.attributes.position.array,h=n.trail.geometry.attributes.alpha.array,d=new b;t.getWorldDirection(d);for(let u=0;u<n.trailCount;u++){let p=l[Math.min(u,l.length-1)],m=l[Math.min(u+1,l.length-1)],g=p.x-m.x,f=p.y-m.y,v=p.z-m.z,y=f*d.z-v*d.y,x=v*d.x-g*d.z,_=g*d.y-f*d.x,M=Math.hypot(y,x,_)||1,T=we.radius*.9*r*(1-u/n.trailCount);y=y/M*T,x=x/M*T,_=_/M*T,c.set([p.x+y,p.y+x,p.z+_,p.x-y,p.y-x,p.z-_],u*6);let C=(1-u/n.trailCount)*Math.min(1,Math.max(0,(p.s-13)/10));h[u*2]=C,h[u*2+1]=C}n.trail.geometry.attributes.position.needsUpdate=!0,n.trail.geometry.attributes.alpha.needsUpdate=!0}function Av(n,e){let t=document.createElement("canvas");t.width=t.height=64;let i=t.getContext("2d"),r=i.createRadialGradient(32,32,0,32,32,32);return r.addColorStop(0,n),r.addColorStop(1,e),i.fillStyle=r,i.fillRect(0,0,64,64),new pt(t)}function hi(n,e=.03){return n.rotation.x=-Math.PI/2,n.position.y=e,n}function Rv(n,e){let t=document.createElement("canvas");t.width=256,t.height=64;let i=t.getContext("2d");i.fillStyle="rgba(8,12,24,0.78)",i.beginPath(),i.roundRect(4,8,248,48,12),i.fill(),i.fillStyle=e,i.fillRect(4,8,10,48),i.font='bold 30px "Trebuchet MS", Arial, sans-serif',i.fillStyle="#ffffff",i.textBaseline="middle",i.fillText(n,24,33);let r=new pt(t);return r.colorSpace=qe,r}function Hp(n,e){let t=Av("rgba(0,0,0,0.42)","rgba(0,0,0,0)"),i=[[-1,-1],[-1,1],[1,-1],[1,1]],r=e.players.map(g=>{let f=e.teams[g.team].def,v=hi(new oe(new rn(.55,.7,32),new nt({color:f.ring,transparent:!0,opacity:.55,depthWrite:!1})));n.add(v);let y=i.map(([x,_])=>{let M=hi(new oe(new dt(1,1),new nt({map:t,transparent:!0,depthWrite:!1})),.015);return M.userData.dir=new ne(-x,-_).normalize(),n.add(M),M});return{p:g,ring:v,shadows:y}}),s=hi(new oe(new rn(.75,.95,40),new nt({color:16773466,transparent:!0,opacity:.95,depthWrite:!1})),.035);n.add(s);let a=hi(new oe(new rn(1.02,1.18,48,1,Math.PI/2,Math.PI*2),new nt({color:6160266,transparent:!0,opacity:.95,depthWrite:!1})),.036);n.add(a);let o=new oe(new Ui(.22,.42,4),new nt({color:16773466}));o.rotation.x=Math.PI,n.add(o);let l=new Sr(new Li({transparent:!0,depthTest:!1}));l.scale.set(3.2,.8,1),l.renderOrder=10,n.add(l);let c=hi(new oe(new rn(.85,1.05,32),new nt({color:8256767,transparent:!0,opacity:.9,depthWrite:!1})),.04);n.add(c);let h=new dt(1,.22);h.translate(.5,0,0);let d=hi(new oe(h,new nt({color:16777215,transparent:!0,opacity:.6,depthWrite:!1})),.05);n.add(d);let u=e.players.map(()=>{let g=hi(new oe(new rn(.7,.92,28),new nt({color:16726843,transparent:!0,opacity:.95,depthWrite:!1})),.038);return g.visible=!1,n.add(g),g}),p=new dt(1,.2);p.translate(.5,0,0);let m=e.players.map(()=>{let g=hi(new oe(p,new nt({color:16726843,transparent:!0,opacity:.75,depthWrite:!1})),.045);return g.visible=!1,n.add(g),g});return{perPlayer:r,halo:s,stamina:a,arrow:o,tag:l,tagFor:null,target:c,aim:d,pressRings:u,pressLines:m,staminaShown:-1}}function Gp(n,e,t,i){for(let o of n.perPlayer){let l=o.p;o.ring.position.set(l.x,.03,l.z),o.ring.visible=l.state!=="dive";for(let c of o.shadows){let h=c.userData.dir;c.position.set(l.x+h.x*.9,.015+1e-4*l.id,l.z+h.y*.9),c.scale.set(2.3,.75,1),c.rotation.z=-Math.atan2(h.y,h.x)}}let r=e.humanTeam>=0?e.teams[e.humanTeam]:null,s=e.controlled,a=!!(r&&s&&e.phase!=="fulltime"&&e.phase!=="goal"&&e.phase!=="halftime");if(n.halo.visible=n.stamina.visible=n.arrow.visible=n.tag.visible=a,n.target.visible=!1,n.aim.visible=!1,a){let o=1+Math.sin(t*6)*.06;n.halo.position.set(s.x,.035,s.z),n.halo.scale.set(o,o,1);let l=Math.max(.02,s.stamina/100);if(Math.abs(l-n.staminaShown)>.01&&(n.staminaShown=l,n.stamina.geometry.dispose(),n.stamina.geometry=new rn(1.02,1.2,48,1,Math.PI/2,Math.PI*2*l),n.stamina.material.color.set(l>.5?6160266:l>.28?16765503:16734794)),n.stamina.position.set(s.x,.036,s.z),n.arrow.position.set(s.x,2.75+Math.sin(t*5)*.12,s.z),n.tag.position.set(s.x,3.45,s.z),n.tagFor!==s&&(n.tagFor=s,n.tag.material.map&&n.tag.material.map.dispose(),n.tag.material.map=Rv(`${s.number}  ${s.name.toUpperCase()}`,Rt(r.def)),n.tag.material.needsUpdate=!0),e.ball.owner===s&&i&&i.aim){let c=kr(e,s,i.aim.x,i.aim.z);if(c){n.target.visible=!0,n.target.position.set(c.x,.04,c.z);let p=1+Math.sin(t*8)*.1;n.target.scale.set(p,p,1)}let h=i.aim.x-s.x,d=i.aim.z-s.z,u=Math.min(14,Math.hypot(h,d));n.aim.visible=!0,n.aim.position.set(e.ball.x,.05,e.ball.z),n.aim.rotation.z=-Math.atan2(d,h),n.aim.scale.set(u,1+(e.charge||0)*1.5,1),n.aim.material.color.setHSL(.15-(e.charge||0)*.15,1,.6)}}for(let o=0;o<e.players.length;o++){let l=e.players[o],c=n.pressRings[o],h=e.teams[l.team];c.visible=h.pressers&&h.pressers.has(l)&&e.phase==="play"&&l!==s&&(h.isHuman||e.showAllPress);let d=n.pressLines[o],u=e.ball.owner;if(d.visible=c.visible&&!!u&&u.team!==l.team,c.visible){c.position.set(l.x,.038,l.z);let p=1+(t*2+o*.3)%1*.45;c.scale.set(p,p,1),c.material.opacity=1-(t*2+o*.3)%1*.6}if(d.visible){let p=u.x-l.x,m=u.z-l.z,g=Math.max(.1,Math.hypot(p,m)-.9);d.position.set(l.x,.045,l.z),d.rotation.z=-Math.atan2(m,p),d.scale.set(g,1,1)}}}var ui=900;function Vp(n){let e=new We,t=new Float32Array(ui*3),i=new Float32Array(ui*3);e.setAttribute("position",new $e(t,3)),e.setAttribute("color",new $e(i,3));let r=new Er(e,new hs({size:.38,vertexColors:!0,transparent:!0,depthWrite:!1,sizeAttenuation:!0}));r.frustumCulled=!1,r.visible=!1,n.add(r);let s=new Float32Array(ui*3),a=new Float32Array(ui);return{points:r,pos:t,col:i,vel:s,life:a,active:0}}function gh(n,e,t,i){let r=new Me;for(let s=0;s<ui;s++){let a=s<ui*.35,o=s*3;if(a){let l=s%5,c=e*(F.halfLength+6)+(l-2)*9,h=(l%2?-1:1)*14;n.pos[o]=c,n.pos[o+1]=32+l*2,n.pos[o+2]=h;let d=i.next()*Math.PI*2,u=i.next()*Math.PI-Math.PI/2,p=9+i.next()*6;n.vel[o]=Math.cos(d)*Math.cos(u)*p,n.vel[o+1]=Math.sin(u)*p,n.vel[o+2]=Math.sin(d)*Math.cos(u)*p,n.life[s]=1.6+i.next()*.8+l*.25}else n.pos[o]=e*(F.halfLength+8+i.next()*10),n.pos[o+1]=6+i.next()*10,n.pos[o+2]=(i.next()-.5)*(F.width+6),n.vel[o]=-e*(4+i.next()*8),n.vel[o+1]=2+i.next()*6,n.vel[o+2]=(i.next()-.5)*4,n.life[s]=3+i.next()*2.5;r.set(t[s%t.length]),n.col[o]=r.r,n.col[o+1]=r.g,n.col[o+2]=r.b}n.active=6,n.points.visible=!0,n.points.geometry.attributes.color.needsUpdate=!0}function Wp(n,e){if(!(n.active<=0)){n.active-=e;for(let t=0;t<ui;t++){let i=t*3;if(n.life[t]<=0){n.pos[i+1]=-50;continue}n.life[t]-=e;let r=t<ui*.35;n.vel[i+1]-=(r?6:3.2)*e;let s=r?1-1.6*e:1-.9*e;n.vel[i]*=s,n.vel[i+2]*=s,r||(n.vel[i+1]=Math.max(n.vel[i+1],-2.2)),n.pos[i]+=n.vel[i]*e,n.pos[i+1]+=n.vel[i+1]*e,n.pos[i+2]+=n.vel[i+2]*e,n.pos[i+1]<.05&&(n.pos[i+1]=.05,n.vel[i]=0,n.vel[i+2]=0)}n.points.geometry.attributes.position.needsUpdate=!0,n.active<=0&&(n.points.visible=!1)}}var uo=["broadcast","wide","player"],Xp={broadcast:"Broadcast",wide:"Tactical Wide",player:"Player Cam"};function jp(n){return{camera:n,mode:"broadcast",focus:new b,eye:new b(0,30,60),shake:0,fov:34,snap:!0,override:null}}function Cv(n,e,t){let i=e.ball,r=.35,s=i.x+i.vx*r,a=i.z+i.vz*r;if(n.override)return n.override(e,t);if(e.phase==="goal"&&n.goalView==="action"&&e.lastShot){let o=e.lastShot.player,c=Math.sign(i.x||1)*F.halfLength-o.x,h=-o.z,d=Math.hypot(c,h)||1,u=-h/d,p=c/d;p<0&&(u=-u,p=-p);let m=d*.75+(n.actionDistance||5.5),g=o.x+c*.45,f=o.z+h*.45;return{eye:new b(g+u*m-c/d*2.5,n.actionHeight||2.6,f+p*m-h/d*2.5),focus:new b(g,1.3,f),fov:50}}if(e.phase==="goal"){let o=Math.sign(i.x)||1,l=e.phaseTime,c=-(Math.sign(i.z)||1),h=Math.min(1,l/3.5);return{eye:new b(o*(F.halfLength-15+h*3),4.2+h*.8,c*(8.5-h*1.5)),focus:new b(o*(F.halfLength-1),1.3,i.z*.25),fov:44}}if(e.phase==="fulltime"||e.phase==="halftime"){let o=0,l=0;for(let h of e.players)o+=h.x,l+=h.z;o/=e.players.length,l/=e.players.length;let c=t*.06+.4;return{eye:new b(o+Math.sin(c)*30,13,l+Math.cos(c)*26),focus:new b(o,1.5,l),fov:46}}if(n.mode==="wide"){let o=n.holdCentre?0:1;return{eye:new b(Ue(s*.2,-5,5)*o,40,F.halfWidth+40),focus:new b(Ue(s*.22,-6,6)*o,0,1.5),fov:40}}if(n.mode==="player"){let o=e.controlled||i.owner||e.players[6],l=e.teams[o.team];return{eye:new b(o.x-l.dir*13,7.5,o.z+7),focus:new b(o.x+l.dir*9,.8,o.z*.85),fov:46}}return{eye:new b(Ue(s*.82,-F.halfLength+6,F.halfLength-6),23,F.halfWidth+27),focus:new b(Ue(s*.9,-F.halfLength+4,F.halfLength-4),0,Ue(a*.4,-6,6)+1),fov:36}}function qp(n,e,t,i){let r=Cv(n,e,t),s=n.snap?1:1-Math.exp(-i*(e.phase==="play"?3.2:1.6));n.snap=!1,n.eye.lerp(r.eye,s),n.focus.lerp(r.focus,s),n.fov=nu(n.fov,r.fov,s);let a=n.camera;if(a.position.copy(n.eye),n.shake>0){let o=n.shake*.25;a.position.x+=Math.sin(t*61)*o,a.position.y+=Math.sin(t*47)*o,n.shake=Math.max(0,n.shake-i*2.5)}a.lookAt(n.focus),Math.abs(a.fov-n.fov)>.01&&(a.fov=n.fov,a.updateProjectionMatrix())}function Yp(n,e,t){let i=new no;i.setFromCamera(new ne(e,t),n);let r=-i.ray.origin.y/i.ray.direction.y;if(!(r>0))return null;let s=i.ray.origin.clone().addScaledVector(i.ray.direction,r);return{x:s.x,z:s.z}}function $p(n){let e=/[?&]platform=tv\b/.test(location.search),t=new Ba({canvas:n,antialias:!0,preserveDrawingBuffer:!1,powerPreference:"high-performance"});return t.setPixelRatio(Math.min(window.devicePixelRatio||1,e?1:1.5)),t.shadowMap.enabled=!0,t.shadowMap.type=Vd,t.toneMapping=Wd,t.toneMappingExposure=1.08,t.outputColorSpace=qe,t}function Pv(n){n.add(new Qa(12375295,2768162,.85));let e=new xs(16773596,2.4);e.position.set(-30,55,35),e.castShadow=!0;let t=/[?&]platform=tv\b/.test(location.search)?1024:2048;e.shadow.mapSize.set(t,t);let i=e.shadow.camera;i.left=-46,i.right=46,i.top=34,i.bottom=-34,i.near=10,i.far=140,e.shadow.bias=-4e-4,e.shadow.normalBias=.02,n.add(e);let r=new xs(13163775,.7);r.position.set(35,40,-30),n.add(r);for(let s of[-1,1])for(let a of[-1,1]){let o=new to(16769712,180,90,1.6);o.position.set(s*(F.halfLength+12),30,a*(F.halfWidth+14)),n.add(o)}}function Kp(n,e){let t=new Ha;t.fog=new ka(1709616,140,380);let i=new Ut(36,16/9,.5,900);Pv(t);let r=ei(4242),s=mp(t,n),a=e.teams.map(v=>v.def),o=yp(t,a);o.screen=xp(t,a);let l=Tp(t,o,a,r),c=e.players.map(v=>{let y=ho(v,e.teams[v.team].def,r);return y.scale.setScalar(1.15),t.add(y),y}),h=Bp(t),d=Hp(t,e),u=Vp(t),p=wp(t,o,l,a,r),m=Ip(t,e,r),g=Np(t),f=jp(i);return{renderer:n,scene:t,camera:i,pitch:s,stadium:o,crowd:l,flags:p,squads:m,turf:g,players:c,ball:h,markers:d,fx:u,director:f,random:r,goalFlash:0,crowdTarget:[.05,.05]}}function po(n,e,t){Op(n.turf,e,t,n.random);for(let i of t){if(i.type==="goal"){let r=Math.sign(e.ball.x)||1,s=e.teams[i.team].def;gh(n.fx,r,[s.shirt,s.shirtTrim,"#ffffff",s.fans[2]],n.random),n.goalFlash=4.5,n.crowdTarget[i.team]=1,n.director.shake=1.4}if(i.type==="shot"&&(n.director.shake=Math.max(n.director.shake,i.power*.5),n.crowdTarget[i.player.team]=Math.max(n.crowdTarget[i.player.team],.45)),i.type==="save"&&(n.crowdTarget[i.player.team]=Math.max(n.crowdTarget[i.player.team],.5)),i.type==="fulltime"){if(i.winner>=0){let a=e.teams[i.winner].def;gh(n.fx,e.teams[i.winner].dir>0?-1:1,[a.shirt,a.shirtTrim,"#ffffff"],n.random),n.goalFlash=3}let r=e.teams[0].score,s=e.teams[1].score;n.crowdTarget[0]=r>=s?.9:.1,n.crowdTarget[1]=s>=r?.9:.1}}}function Iv(n){let e=n.ball.owner;if(!e)return null;let t=n.setPiece,i=n.phase==="setpiece"&&t&&t.taker===e?t.kind:null;return i==="throw"?"throw":e.isKeeper&&i!=="goalkick"&&Vi(n.teams[e.team].dir,e.x,e.z)?"chest":null}function Lv(n,e){let t=n.owner,i=e==="throw"?.08:.4;return{...n,x:t.x+Math.cos(t.facing)*i,z:t.z+Math.sin(t.facing)*i,y:e==="throw"?2.6:1.3,vx:0,vy:0,vz:0}}function bs(n,e,t,i,r){let s=e.ball,a=Iv(e);for(let l=0;l<e.players.length;l++){let c=e.players[l];Cp(n.players[l],c,t,s.owner===c?a:null,i)}kp(n.ball,a?Lv(s,a):s,n.camera,i),gp(n.pitch.goals,e.ball),Gp(n.markers,e,t,r),Wp(n.fx,i),n.goalFlash>0&&(n.goalFlash-=i),Mp(n.stadium.boards,t,n.goalFlash);let o=Bs(e).split(":")[0]+"'";_p(n.stadium.screen,[e.teams[0].score,e.teams[1].score],o,n.goalFlash>0&&Math.floor(n.goalFlash*2)%2===0);for(let l=0;l<2;l++)e.phase!=="goal"&&e.phase!=="fulltime"&&(n.crowdTarget[l]+=(.06-n.crowdTarget[l])*Math.min(1,i*.8));if(e.phase==="play"&&Math.abs(s.x)>F.halfLength-16){let l=e.teams.find(c=>Math.sign(s.x)===c.dir);l&&(n.crowdTarget[l.index]=Math.max(n.crowdTarget[l.index],.22))}Ep(n.crowd,t,i,n.crowdTarget),Ap(n.flags,t,n.crowd.excite,i),Up(n.squads,t,n.crowd.excite,i),zp(n.turf,e,i,n.random),n.turf.points.material.uniforms.uScale.value=n.renderer.domElement.height/(2*Math.tan(n.camera.fov*Math.PI/360));for(let l of n.pitch.flags)l.rotation.y=Math.sin(t*3+l.position.x)*.3;qp(n.director,e,t,i),n.renderer.render(n.scene,n.camera)}function Zp(n,e,t){n.renderer.setSize(e,t,!1),n.camera.aspect=e/t,n.camera.updateProjectionMatrix()}function Jp(n){let e=new Set,t=new Set,i={keys:e,pressed:t,mouse:{x:0,y:0,inside:!1},buttons:new Set,clicked:new Set,released:new Set,idle:0,lastActivity:0};return window.addEventListener("keydown",r=>{["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Tab"].includes(r.code)&&r.preventDefault(),e.has(r.code)||t.add(r.code),e.add(r.code),i.idle=0}),window.addEventListener("keyup",r=>{e.delete(r.code),r.code==="KeyJ"&&i.released.add(0)}),window.addEventListener("blur",()=>e.clear()),n.addEventListener("mousemove",r=>{let s=n.getBoundingClientRect();i.mouse.x=(r.clientX-s.left)/s.width*2-1,i.mouse.y=-((r.clientY-s.top)/s.height)*2+1,i.mouse.inside=!0}),n.addEventListener("mouseleave",()=>{i.mouse.inside=!1}),n.addEventListener("mousedown",r=>{i.buttons.add(r.button),i.clicked.add(r.button),i.idle=0}),window.addEventListener("mouseup",r=>{i.buttons.delete(r.button)&&i.released.add(r.button)}),n.addEventListener("contextmenu",r=>r.preventDefault()),i}function Qp(n,e,t){let i=n.keys,r=i.has("KeyW")||i.has("ArrowUp"),s=i.has("KeyS")||i.has("ArrowDown"),a=i.has("KeyA")||i.has("ArrowLeft"),o=i.has("KeyD")||i.has("ArrowRight"),l=(r?1:0)-(s?1:0),c=(o?1:0)-(a?1:0),h=0,d=-1;if(e){let B={x:0,y:0,z:0},O=e.matrixWorld.elements;B.x=-O[8],B.z=-O[10];let z=Math.hypot(B.x,B.z)||1;h=B.x/z,d=B.z/z}let u=-d,p=h,m=h*l+u*c,g=d*l+p*c,f=Math.hypot(m,g);f>1&&(m/=f,g/=f),f>0?n.idle=0:n.idle+=t;let v=B=>{let O=n.pressed.has(B);return n.pressed.delete(B),O},y=B=>{let O=n.clicked.has(B);return n.clicked.delete(B),O},x=B=>{let O=n.released.has(B);return n.released.delete(B),O},_=y(0),M=y(2),T=v("KeyJ"),C=v("KeyK"),I=null;v("Digit1")&&(I=0),v("Digit2")&&(I=1),v("Digit3")&&(I=2);let D=v("Space")||v("KeyL");return{moveX:m,moveZ:g,sprint:i.has("ShiftLeft")||i.has("ShiftRight"),aim:n.mouse.inside&&e?Yp(e,n.mouse.x,n.mouse.y):null,shootDown:n.buttons.has(0)||i.has("KeyJ"),shootUp:x(0),pass:M||C,loft:D,slide:D,tackle:_||T,press:M||C,switch:v("KeyE"),skill:v("KeyQ"),flick:v("KeyF"),tactic:I,idle:n.idle,camera:v("KeyC"),pause:v("KeyP")||v("Escape"),mute:v("KeyM")}}var Uv=(n,e)=>e[Math.floor(n.rng?n.time*7.31%e.length:0)];function Dv(n,e){let t=n.teams[e.team];return Math.round(Math.hypot(t.dir*F.halfLength-e.x,e.z))}function ef(n,e){let t=i=>n.teams[i].players[0].name;switch(e.type){case"shot":{if(e.kind&&e.kind!=="shot"&&e.kind!=="finesse")return null;let i=Dv(n,e.player);return e.kind==="finesse"?`${e.player.name} tries to curl one into the far corner from ${i} metres\u2026`:Uv(n,[`${e.player.name} lets fly from ${i} metres!`,`${e.player.name} shoots from ${i} metres \u2014 ${t(1-e.player.team)} at full stretch!`,`Strike from ${e.player.name}, ${i} metres out!`])}case"acrobatic":return{bicycle:`${e.player.name} goes for the bicycle kick!`,volley:`${e.player.name} meets it on the volley!`,header:`${e.player.name} throws himself at it \u2014 diving header!`}[e.kind];case"save":return e.parried?`${e.player.name} tips it round the post!`:`Great save by ${e.player.name}!`;case"tackle":return e.won?e.slide?`Sliding tackle from ${e.player.name} \u2014 clean as you like.`:`${e.player.name} wins it back.`:null;case"skill":return e.kind==="roulette"?`${e.player.name} spins away with a roulette!`:`${e.player.name} flicks it over his marker!`;case"goal":{let i=e.record;if(i.ownGoal)return`Own goal! ${i.name} turns it into his own net.`;let r={bicycle:"an overhead kick",volley:"a thunderous volley",header:"a diving header",finesse:"a curler into the corner"}[i.kind];return`GOAL! ${i.name}${r?` with ${r}`:""}${i.assist?`, set up by ${i.assist}`:""}!`}case"setpiece":return e.kind==="corner"?`Corner to ${n.teams[e.team].def.name}.`:null;case"tactic":return`${n.teams[e.team].def.name} switch to ${["a deep block","a balanced shape","a high press"][e.tactic]}.`;case"press":return`${n.teams[e.team].def.name} press the man on the ball.`;case"halftime":return`Half time: ${n.teams[0].def.display} ${n.teams[0].score} \u2013 ${n.teams[1].score} ${n.teams[1].def.display}.`;case"fulltime":return"Full time at the Harbour Cup.";default:return null}}function tf(n){let e=Math.floor(xi(n))+1,t=n.half*45;return e>t?`${t}+${e-t}'`:`${e}'`}var vh={bicycle:"BICYCLE KICK",volley:"VOLLEY",header:"DIVING HEADER",finesse:"CURLER"},Nv={GK:"GOALKEEPER",LB:"LEFT BACK",RB:"RIGHT BACK",CB:"CENTRE BACK",LM:"LEFT MIDFIELD",CM:"CENTRE MIDFIELD",RM:"RIGHT MIDFIELD",ST:"STRIKER"};function yh(n,e){let[t,i]=e.teams.map(s=>s.def);n.innerHTML=`
    <div class="scoreboard">
      <div class="sb-team"><div class="sb-chip" style="background:${Rt(t)}"></div><span>${t.display}</span></div>
      <div class="sb-score"><span data-s="0">0</span><span class="dash">\u2013</span><span data-s="1">0</span></div>
      <div class="sb-team"><span>${i.display}</span><div class="sb-chip" style="background:${Rt(i)}"></div></div>
      <div class="sb-clock"><div class="time">00:00</div><div class="half">1ST HALF</div></div>
    </div>
    ${e.cupRound?`<div class="sb-comp">\u{1F3C6} HARBOUR CUP \xB7 ${e.cupRound}</div>`:""}
    <div class="scorers"></div>
    <div class="tactics">
      <h4>MENTALITY \xB7 ${t.display} \xB7 ${e.teams[0].formation.label}</h4>
      <div class="mentality">${vi.map((s,a)=>`<div data-t="${a}"><b>${a+1}</b>${s.label}</div>`).join("")}</div>
      <div class="poss"><span class="pa">50%</span><span style="color:#9fb3d9">POSSESSION</span><span class="pb">50%</span></div>
      <div class="poss-bar"><div class="pba" style="background:${Rt(t)};width:50%"></div><div class="pbb" style="background:${Rt(i)};flex:1"></div></div>
      <div class="press-call"></div>
    </div>
    <div class="player-card">
      <div class="pc-top"><div class="pc-num" style="background:${Rt(t)}">7</div><div><div class="pc-name">\u2014</div><div class="pc-role">\u2014</div></div></div>
      <div class="meter"><label><span>STAMINA</span><span class="st-v">100</span></label><div class="bar"><div class="fill st" style="width:100%;background:#5dff8a"></div></div></div>
      <div class="meter"><label><span>SHOT POWER</span><span class="pw-v">HOLD CLICK</span></label><div class="bar"><div class="fill pw" style="width:0%;background:linear-gradient(90deg,#ffd23f,#ff5a1f)"></div></div></div>
    </div>
    <div class="radar"><canvas width="228" height="148"></canvas></div>
    <div class="controls-hint"><b>WASD</b> move \xB7 <b>SHIFT</b> sprint \xB7 <b>HOLD L-CLICK</b> shoot (+SHIFT curl) \xB7 <b>R-CLICK</b> pass \xB7 <b>SPACE</b> through ball / slide \xB7 <b>Q F</b> skills \xB7 <b>E</b> switch \xB7 <b>1-3</b> tactics \xB7 <b>C</b> camera</div>
    <div class="banner"></div>
    <div class="restart-hint"></div>
    <div class="commentary" style="opacity:0"><b class="cm-min"></b><span class="cm-text"></span></div>
    <div class="replay-badge" style="display:none">\u25CF REPLAY <span>any key to skip</span></div>`;let r=s=>n.querySelector(s);return{root:n,score:[r('[data-s="0"]'),r('[data-s="1"]')],time:r(".sb-clock .time"),half:r(".sb-clock .half"),scorers:r(".scorers"),mentality:[...n.querySelectorAll(".mentality div")],pa:r(".pa"),pb:r(".pb"),pba:r(".pba"),press:r(".press-call"),card:r(".player-card"),num:r(".pc-num"),name:r(".pc-name"),role:r(".pc-role"),st:r(".st"),stV:r(".st-v"),pw:r(".pw"),pwV:r(".pw-v"),radar:r(".radar canvas"),hint:r(".controls-hint"),tactics:r(".tactics"),banner:r(".banner"),restart:r(".restart-hint"),replay:r(".replay-badge"),commentary:r(".commentary"),cmMin:r(".cm-min"),cmText:r(".cm-text"),commentaryUntil:0,bannerUntil:0,bannerKey:"",last:{}}}function wt(n,e,t,i,r="textContent"){n.last[e]!==i&&(n.last[e]=i,t[r]=i)}function _n(n,e,t,i="",r="",s=2.2){n.banner.className=`banner ${r}`,n.banner.innerHTML=`<div class="big">${t}</div>${i?`<div class="small">${i}</div>`:""}`,n.bannerUntil=e+s}function fo(n,e,t){let[i,r]=e.teams;wt(n,"s0",n.score[0],String(i.score)),wt(n,"s1",n.score[1],String(r.score)),wt(n,"time",n.time,Bs(e));let s=e.phase==="fulltime"?"FULL TIME":e.phase==="halftime"?"HALF TIME":e.half===1?"1ST HALF":"2ND HALF";wt(n,"half",n.half,s);let a=e.goals.map(g=>`<span style="border-left:4px solid ${Rt(e.teams[g.team].def)}">\u26BD ${g.name}${g.ownGoal?" (OG)":""} ${g.minute}'</span>`).join("");wt(n,"scorers",n.scorers,a,"innerHTML");let o=e.humanTeam>=0?e.teams[e.humanTeam]:i;n.mentality.forEach((g,f)=>g.classList.toggle("on",f===o.tactic));let l=i.stats.possession,c=r.stats.possession,h=l+c>0?Math.round(l/(l+c)*100):50;wt(n,"pa",n.pa,`${h}%`),wt(n,"pb",n.pb,`${100-h}%`),wt(n,"pba",n.pba.style,`${h}%`,"width"),wt(n,"press",n.press,o.pressCall>0?"\u25B6 PRESSING THE BALL!":"");let d=e.controlled;if(n.card.style.display=d?"":"none",d){wt(n,"num",n.num,String(d.number)),wt(n,"name",n.name,d.name.toUpperCase()),wt(n,"role",n.role,Nv[d.role]);let g=Math.round(d.stamina);wt(n,"stV",n.stV,String(g)),wt(n,"st",n.st.style,`${g}%`,"width"),wt(n,"stc",n.st.style,g>50?"#5dff8a":g>28?"#ffd23f":"#ff5a4a","background");let f=Math.round((e.charge||0)*100);wt(n,"pw",n.pw.style,`${f}%`,"width"),wt(n,"pwV",n.pwV,f>0?`${f}%`:e.ball.owner===d?"HOLD CLICK":"\u2014")}t>n.commentaryUntil&&n.commentary.style.opacity!=="0"&&(n.commentary.style.opacity="0"),t>n.bannerUntil&&n.banner.innerHTML&&(n.banner.innerHTML="",n.banner.className="banner");let u=e.setPiece,p=!e.autopilot&&e.phase!=="play"&&u&&u.taker===e.controlled&&(e.phase==="kickoff"||e.phase==="setpiece"),m=p?{kickoff:"KICK-OFF",throw:"THROW-IN",corner:"CORNER",goalkick:"GOAL KICK"}[u.kind]:"";wt(n,"restart",n.restart,p?`YOUR ${m} \xB7 aim with the mouse \xB7 <b>R-CLICK</b> pass \xB7 <b>SPACE</b> lofted ball \xB7 <b>HOLD L-CLICK</b> shoot`:"","innerHTML"),n.restart.style.display=p?"":"none",Ov(n.radar,e)}function Ov(n,e){let t=n.getContext("2d"),i=n.width,r=n.height,s=c=>(c+F.halfLength)/F.length*(i-8)+4,a=c=>(c+F.halfWidth)/F.width*(r-8)+4;t.fillStyle="#1f6b2b",t.fillRect(0,0,i,r),t.strokeStyle="rgba(255,255,255,0.6)",t.lineWidth=1.2,t.strokeRect(4,4,i-8,r-8),t.beginPath(),t.moveTo(i/2,4),t.lineTo(i/2,r-4),t.stroke(),t.beginPath(),t.arc(i/2,r/2,F.centreRadius/F.length*(i-8),0,Math.PI*2),t.stroke();let o=F.penaltyDepth/F.length*(i-8),l=F.penaltyWidth/F.width*(r-8);t.strokeRect(4,r/2-l/2,o,l),t.strokeRect(i-4-o,r/2-l/2,o,l);for(let c of e.players){let h=e.teams[c.team].def;t.fillStyle=c.isKeeper?h.keeper:Rt(h),t.beginPath(),t.arc(s(c.x),a(c.z),c===e.controlled?5.5:4,0,Math.PI*2),t.fill(),c===e.controlled&&(t.strokeStyle="#fff15a",t.lineWidth=2,t.stroke())}t.fillStyle="#ffffff",t.beginPath(),t.arc(s(e.ball.x),a(e.ball.z),3,0,Math.PI*2),t.fill(),t.strokeStyle="#000",t.lineWidth=1,t.stroke()}function mo(n,e,t,i){for(let r of t){let s=ef(e,r);if(s&&(r.type==="goal"||r.type==="acrobatic"||i>n.commentaryUntil-2.6)&&(n.cmMin.textContent=tf(e),n.cmText.textContent=s,n.commentary.style.opacity="1",n.commentaryUntil=i+4.5),r.type==="goal"){let a=r.record,o=a.ownGoal?`${a.name} (own goal)`:a.name,l=a.assist&&!a.ownGoal?` \xB7 assist ${a.assist}`:"",c=vh[a.kind]?`${vh[a.kind]}! `:"";_n(n,i,"GOAL!",`${c}${o} ${a.minute}'${l}`,"goal",3.8)}else if(r.type==="acrobatic")_n(n,i,`${vh[r.kind]}!`,r.player.name,"skill",1.2);else if(r.type==="skill"&&n.bannerUntil<i)_n(n,i,r.kind==="roulette"?"ROULETTE!":"RAINBOW FLICK!",r.player.name,"skill",1);else if(r.type==="save"&&n.bannerUntil<i)_n(n,i,"SAVE!",`${r.player.name} ${r.parried?"tips it away":"holds on"}`,"",1.6);else if(r.type==="setpiece"){let a={corner:"CORNER",throw:"THROW-IN",goalkick:"GOAL KICK"}[r.kind];(n.bannerUntil<i||r.kind==="corner")&&_n(n,i,a,e.teams[r.team].def.name,"",1.3)}else r.type==="halftime"?_n(n,i,"HALF TIME",`${e.teams[0].def.display} ${e.teams[0].score} \u2013 ${e.teams[1].score} ${e.teams[1].def.display}`,"",4):r.type==="kickoff"&&e.half===2&&e.halfClock<.1&&e.goals.length===e.teams[0].score+e.teams[1].score&&e.phaseTime<.1&&n.lastKickoffHalf!==2?(n.lastKickoffHalf=2,_n(n,i,"SECOND HALF","Ends switched","",1.8)):r.type==="tactic"?_n(n,i,vi[r.tactic].label.toUpperCase(),"Team mentality changed","",1.2):r.type==="press"&&n.bannerUntil<i&&_n(n,i,"PRESS!","Nearest team-mate hunts the ball","",1)}}var xh=[{label:"3 min",seconds:90},{label:"5 min",seconds:150},{label:"8 min",seconds:240}],nf=/[?&]platform=tv\b/.test(location.search)?[["\u2191 \u2193 \u2190 \u2192","Mover jugador"],["OK corto","Pase / presi\xF3n"],["OK mantenido","Cargar disparo / entrada"],["Atr\xE1s","Volver a Riffan Games"]]:[["WASD / Arrows","move \u2014 Shift to sprint (watch your stamina)"],["Mouse","aim passes and shots"],["Hold Left Click","charge a shot \u2014 release to strike (power lifts it); with Shift: a finesse curler"],["Right Click","pass to the highlighted team-mate"],["Space","lofted through ball \xB7 without the ball: slide tackle"],["Left Click (no ball)","tackle \xB7 Right Click: call a press"],["Q \xB7 F","roulette spin \xB7 rainbow flick over a defender"],["E","switch player \xB7 1-3 mentality \xB7 C camera \xB7 P pause"]];function zv(n,e,t,i){return`<button class="btn club ${i?"on":""}" data-${t}="${e}"><i style="background:linear-gradient(90deg, ${n.shirt} 62%, ${n.shirtTrim} 62%)"></i>${n.display}</button>`}function Fv(n,e){return`<div class="board"><i class="half"></i><i class="box"></i><i class="circle"></i>${n.slots.map((i,r)=>`<b style="left:${i.x/50*100}%;top:${50+i.z/21*44}%;background:${r===0?"#ffd23f":e}">${n.numbers[r]}</b>`).join("")}</div>`}function rf(n,e,t){let i=(s,a,o)=>s.map((l,c)=>`<button class="btn ${c===o?"on":""}" data-${a}="${c}">${l}</button>`).join(""),r=()=>{let s=e.mode===1;e.rival===e.team&&(e.rival=$h(e.team));let a=tt[e.team],o=tt[e.rival],l=e.formation??a.formation,c=Jn[l];n.innerHTML=`
      <div class="screen"><div class="panel title-panel">
        <div class="title">FLOODLIGHT <span>DERBY</span></div>
        <div class="subtitle">SEVEN-A-SIDE NIGHT FOOTBALL \xB7 16 CLUBS \xB7 4 FORMATIONS \xB7 THE HARBOUR CUP</div>
        <div class="title-cols"><div class="title-left">
          <div class="row"><div class="lbl">MODE</div>${i(["Friendly","Harbour Cup \xB7 16-club knockout"],"mode",e.mode)}</div>
          <div class="row top"><div class="lbl">YOUR CLUB</div><div class="clubs">${tt.map((d,u)=>zv(d,u,"team",u===e.team)).join("")}</div></div>
          <div class="row blurb"><div class="lbl"></div><span>${a.name} \xB7 ${Gi(a).label} \xB7 plays ${a.formation} \xB7 rated ${a.rating}</span></div>
          ${s?`<div class="row blurb cupnote"><div class="lbl">CUP</div><span>Four knockout rounds from the last sixteen to the final; a level tie goes to penalties.</span></div>
        <div class="row"><div class="lbl"></div><div class="cup-path">${hn.map(d=>`<span>${d}</span>`).join("<i>\u203A</i>")}<i>\u203A</i><b>\u{1F3C6}</b></div></div>`:`<div class="row"><div class="lbl">OPPONENT</div><button class="btn" data-rival-step="-1">\u25C0</button><div class="rival"><i style="background:linear-gradient(90deg, ${o.shirt} 62%, ${o.shirtTrim} 62%)"></i><b>${o.name}</b><small>${Gi(o).label} \xB7 ${o.formation} \xB7 rated ${o.rating}</small></div><button class="btn" data-rival-step="1">\u25B6</button></div>`}
        </div><div class="title-right">
          <div class="row"><div class="lbl">FORMATION</div>${i(Cs.map(d=>d===a.formation?`${d}<sup>club</sup>`:d),"shape",Cs.indexOf(l))}</div>
          <div class="row top"><div class="lbl"></div>${Fv(c,Rt(a))}<span class="shape-blurb">${c.blurb}</span></div>
          <div class="row"><div class="lbl">DIFFICULTY</div>${i(Object.values(Ln).map(d=>d.label),"diff",e.difficulty)}</div>
          <div class="row blurb"><div class="lbl"></div><span>${Object.values(Ln)[e.difficulty].blurb}</span></div>
          <div class="row"><div class="lbl">MATCH</div>${i(xh.map(d=>d.label),"len",e.length)}</div>
          <button class="btn primary" data-go>${s?"ENTER THE CUP \u25B6":"KICK OFF \u25B6"}</button>
        </div></div>
        <div class="keys">${nf.map(([d,u])=>`<div><b>${d}</b><span>${u}</span></div>`).join("")}</div>
      </div></div>`;let h=(d,u,p)=>n.querySelectorAll(`[data-${d}]`).forEach(m=>m.addEventListener("click",()=>{e[u]=+m.dataset[d],p?.(),r()}));h("mode","mode"),h("team","team",()=>{e.formation=null}),h("diff","difficulty"),h("len","length"),n.querySelectorAll("[data-shape]").forEach(d=>d.addEventListener("click",()=>{e.formation=Cs[+d.dataset.shape],r()})),n.querySelectorAll("[data-rival-step]").forEach(d=>d.addEventListener("click",()=>{let u=tt.length;do e.rival=(e.rival+Number(d.dataset.rivalStep)+u)%u;while(e.rival===e.team);r()})),n.querySelector("[data-go]").addEventListener("click",()=>{n.innerHTML="",t(e)})};r()}function _h(n,e,t,i){let r=(h,d,u,p)=>{let m=tt[h],g=h===e.human?" me":"";return`<div class="bteam${u?" won":""}${g}"><i style="background:linear-gradient(135deg, ${m.shirt} 55%, ${m.shirtTrim} 55%)"></i><span>${m.display}</span><b>${d??""}${p!=null?`<sup>(${p})</sup>`:""}</b></div>`},s=h=>`<div class="btie">${r(h.a,h.ga,h.winner===h.a,h.pens?.[0])}${r(h.b,h.gb,h.winner===h.b,h.pens?.[1])}</div>`,a=hn.map((h,d)=>{let u=e.rounds[d]??Array.from({length:tt.length/2>>d},()=>null);return`<div class="bcol"><h4>${h}</h4>${u.map(p=>p?s(p):'<div class="btie empty"><div class="bteam">\u2014</div><div class="bteam">\u2014</div></div>').join("")}</div>`}).join(""),o=e.champion===null?'<div class="bcup">\u{1F3C6}<span>?</span></div>':`<div class="bcup won">\u{1F3C6}<span style="color:${Rt(tt[e.champion])}">${tt[e.champion].display}</span><small>CUP WINNERS</small></div>`,l=Is(e),c=l?`YOUR ${hn[e.round]}: ${tt[e.human].display} v ${tt[gi(e)].display}`:e.champion===e.human?`${tt[e.human].display} ARE HARBOUR CUP CHAMPIONS!`:`${tt[e.human].display} ARE OUT \xB7 ${tt[e.champion].display} WIN THE CUP`;n.innerHTML=`<div class="screen"><div class="panel bracket">
    <div class="ft">HARBOUR CUP</div>
    <div class="bhead">16 CLUBS \xB7 ${c}</div>
    <div class="bgrid">${a}<div class="bcol"><h4>WINNERS</h4>${o}</div></div>
    <div class="row" style="justify-content:center">${l?`<button class="btn primary" data-play>PLAY ${hn[e.round]} \u25B6</button>`:""}<button class="btn primary" style="background:rgba(255,255,255,0.12);color:#fff" data-menu>MAIN MENU</button></div>
  </div></div>`,n.querySelector("[data-play]")?.addEventListener("click",t),n.querySelector("[data-menu]").addEventListener("click",i)}function sf(n,e,t){n.innerHTML=`<div class="screen"><div class="panel" style="text-align:center">
    <div class="pause-title">PAUSED</div>
    <div class="row" style="justify-content:center;margin-top:18px"><button class="btn primary" data-r>RESUME</button><button class="btn primary" style="background:rgba(255,255,255,0.12);color:#fff" data-q>QUIT TO MENU</button></div>
    <div class="keys" style="text-align:left">${nf.map(([i,r])=>`<b>${i}</b><span>${r}</span>`).join("")}</div>
  </div></div>`,n.querySelector("[data-r]").addEventListener("click",e),n.querySelector("[data-q]").addEventListener("click",t)}function Bv(n){let e=null,t=-1,[i,r]=n.teams,s=i.score===r.score?-1:i.score>r.score?0:1;for(let a of n.players){let o=a.stats,l=o.goals*10+o.passesDone*.5+o.saves*2.5+o.tackles*.5+o.shots*.6+(a.team===s?15:0);l>t&&(t=l,e=a)}return e}function kv(n){let[e,t]=n.teams,i=l=>l.players.reduce((c,h)=>c+h.stats.passes,0),r=l=>l.players.reduce((c,h)=>c+h.stats.passesDone,0),s=e.stats.possession,a=t.stats.possession,o=s+a>0?Math.round(s/(s+a)*100):50;return[["POSSESSION",`${o}%`,`${100-o}%`,o,100-o],["SHOTS",e.stats.shots,t.stats.shots],["ON TARGET",e.stats.onTarget,t.stats.onTarget],["PASSES COMPLETED",`${r(e)}/${i(e)}`,`${r(t)}/${i(t)}`,r(e),r(t)],["TACKLES WON",e.stats.tackles,t.stats.tackles],["SAVES",e.stats.saves,t.stats.saves],["CORNERS",e.stats.corners,t.stats.corners]]}function go(n,e,t,i,r="",s=null){let[a,o]=e.teams,l={bicycle:"bicycle kick",volley:"volley",header:"diving header",finesse:"curler"},c=g=>e.goals.filter(f=>f.team===g).map(f=>`\u26BD ${f.name}${f.ownGoal?" (OG)":""} ${f.minute}'${l[f.kind]?` <i style="color:#7dfcff">${l[f.kind]}</i>`:""}`).join("<br>"),h=kv(e).map(([g,f,v,y,x])=>{let _=y??f,T=_+(x??v)||1;return`<div class="stat"><span>${f}</span><div><div class="name">${g}</div><div class="bars"><div style="width:${_/T*100}%;background:${Rt(a.def)}"></div><div style="flex:1;background:${Rt(o.def)}"></div></div></div><span class="v2">${v}</span></div>`}).join(""),d=Bv(e),u=a.score===o.score?r?"LEVEL AT FULL TIME \xB7 DECIDED ON PENALTIES":"HONOURS EVEN":`${(a.score>o.score?a:o).def.name.toUpperCase()} WIN`,p=s?tu(s).map(g=>`<span class="${g.won?"won":"lost"}">${g.round} <b>${g.mine}\u2013${g.theirs}${g.pens?` (${g.pens[0]}\u2013${g.pens[1]} p)`:""}</b> v ${tt[g.opponent].display} ${g.won?"\u2713":"\u2717"}</span>`).join(""):"",m=s&&s.champion===s.human?'<div class="ft-trophy">\u{1F3C6}</div>':"";n.innerHTML=`<div class="screen" style="background:radial-gradient(ellipse at center, rgba(8,12,30,0.15), rgba(4,6,16,0.45))"><div class="panel result">
    ${m}<div class="ft">FULL TIME</div>
    <div class="final">
      <div class="fteam"><i style="background:${Rt(a.def)}"></i>${a.def.display}</div>
      <div class="fscore">${a.score} \u2013 ${o.score}</div>
      <div class="fteam"><i style="background:${Rt(o.def)}"></i>${o.def.display}</div>
    </div>
    ${e.cupRound!==null?`<div class="cupline">HARBOUR CUP ${e.cupRound}${r?` \xB7 ${r}`:""}</div>`:""}
    <div style="text-align:center;color:#9fb3d9;letter-spacing:3px;font-weight:800;margin-bottom:8px">${u}</div>
    <div class="goals"><div>${c(0)}</div><div>${c(1)}</div></div>
    ${p?`<div class="cuprun">CUP RUN ${p}</div>`:""}
    ${h}
    <div class="motm">PLAYER OF THE MATCH \xB7 <b>${d.name.toUpperCase()}</b> (${e.teams[d.team].def.display}) \u2014 ${d.isKeeper?`${d.stats.saves} saves`:`${d.stats.goals} goals, ${d.stats.shots} shots, ${d.stats.passesDone} passes completed`}</div>
    <div class="row" style="justify-content:center"><button class="btn primary" data-re>${t.label}</button><button class="btn primary" style="background:rgba(255,255,255,0.12);color:#fff" data-menu>MAIN MENU</button></div>
  </div></div>`,n.querySelector("[data-re]").addEventListener("click",t.onNext),n.querySelector("[data-menu]").addEventListener("click",i)}function af(){return{ctx:null,muted:!1,crowdGain:null,roarGain:null,master:null}}function of(n,e){let t=Math.floor(n.sampleRate*e),i=n.createBuffer(1,t,n.sampleRate),r=i.getChannelData(0),s=0;for(let a=0;a<t;a++)s=.97*s+.03*(Math.random()*2-1),r[a]=s*6+(Math.random()*2-1)*.08;return i}function Mh(n){if(n.ctx){n.ctx.state==="suspended"&&n.ctx.resume();return}let e=window.AudioContext||window.webkitAudioContext;if(!e)return;let t=new e;n.ctx=t,n.master=t.createGain(),n.master.gain.value=n.muted?0:.8,n.master.connect(t.destination);let i=of(t,3),r=t.createBufferSource();r.buffer=i,r.loop=!0;let s=t.createBiquadFilter();s.type="bandpass",s.frequency.value=520,s.Q.value=.6,n.crowdGain=t.createGain(),n.crowdGain.gain.value=.12,r.connect(s).connect(n.crowdGain).connect(n.master),r.start();let a=t.createBufferSource();a.buffer=i,a.loop=!0,a.playbackRate.value=1.3;let o=t.createBiquadFilter();o.type="bandpass",o.frequency.value=900,o.Q.value=.5,n.roarGain=t.createGain(),n.roarGain.gain.value=0,a.connect(o).connect(n.roarGain).connect(n.master),a.start()}function lf(n,e){n.muted=e,n.master&&(n.master.gain.value=e?0:.8)}function vo(n,e,t,i,r="sine",s=.2,a=0){let o=n.ctx,l=o.createOscillator(),c=o.createGain();l.type=r,l.frequency.setValueAtTime(e,t),a&&l.frequency.exponentialRampToValueAtTime(Math.max(30,e+a),t+i),c.gain.setValueAtTime(1e-4,t),c.gain.exponentialRampToValueAtTime(s,t+.01),c.gain.exponentialRampToValueAtTime(1e-4,t+i),l.connect(c).connect(n.master),l.start(t),l.stop(t+i+.05)}function Cr(n,e=1){if(!n.ctx)return;let t=n.ctx.currentTime;for(let i=0;i<e;i++){let r=t+i*.42,s=i===e-1&&e>1?.7:.32,a=n.ctx.createOscillator(),o=n.ctx.createOscillator(),l=n.ctx.createGain(),c=n.ctx.createGain();a.frequency.value=2650,o.frequency.value=42,l.gain.value=140,o.connect(l).connect(a.frequency),c.gain.setValueAtTime(1e-4,r),c.gain.exponentialRampToValueAtTime(.12,r+.02),c.gain.setValueAtTime(.12,r+s-.05),c.gain.exponentialRampToValueAtTime(1e-4,r+s),a.connect(c).connect(n.master),a.start(r),o.start(r),a.stop(r+s+.05),o.stop(r+s+.05)}}function bh(n,e=.5){if(!n.ctx)return;let t=n.ctx.currentTime;vo(n,140+e*60,t,.12,"sine",.35+e*.3,-90),vo(n,900,t,.03,"square",.04*(.5+e))}function cf(n){if(!n.ctx)return;let e=n.ctx.currentTime;vo(n,1180,e,.6,"triangle",.2),vo(n,1770,e,.4,"sine",.1)}function hf(n){if(!n.ctx)return;let e=n.ctx,t=e.createBufferSource();t.buffer=of(e,.4);let i=e.createBiquadFilter();i.type="highpass",i.frequency.value=2500;let r=e.createGain();r.gain.setValueAtTime(.5,e.currentTime),r.gain.exponentialRampToValueAtTime(.001,e.currentTime+.4),t.connect(i).connect(r).connect(n.master),t.start()}function uf(n,e,t){if(!n.ctx)return;let i=n.ctx.currentTime;n.crowdGain.gain.setTargetAtTime(.08+e*.35,i,.3),n.roarGain.gain.setTargetAtTime(t*.55,i,t>.5?.08:.8)}var Hv=3600*12;function Mn(n,e,t){for(let i=0;i<Hv;i++){Dn(n,St,null);let r=e(n);if(t&&t.push(...n.events),n.events.length=0,r)return!0;if(n.phase==="fulltime")return!1}return!1}function Gv(n){for(let e=1;e<5e3;e++){let t=ei(e),i=Ps(0,t);for(;i.round<n&&!i.out;){let[r,s]=Ro(t,0,gi(i));Nr(i,r,s,t)}if(!i.out&&i.round===n&&gi(i)===1)return{cup:i,rng:t}}return null}function df(n,e,t){Tt.realSecondsPerHalf=150;let i=t.get("cup"),r=(t.get("clubs")||"0,1").split(",").map(Number),s=Hr({seed:e,humanTeam:0,difficulty:"normal",clubs:r,cupRound:i!==null?hn[Number(i)]:null});s.autopilot=!0;let a=[],o=[],l={push:(...u)=>{o.push(...u),o.length>40&&o.splice(0,o.length-40)}},c=Number(t.get("minute")||0);if(n==="match"){let u=c||63;if(Mn(s,m=>(m.half-1)*45+m.halfClock/Tt.realSecondsPerHalf*45>=u&&m.phase==="play",l),Mn(s,m=>m.phase==="play"&&m.ball.owner&&Math.abs(m.ball.x)<F.halfLength-8&&m.ball.owner.team===Number(t.get("team")||0)&&!m.ball.owner.isKeeper,l),t.get("moment")==="acrobatic"){let m=t.get("kind");Mn(s,g=>g.events.some(f=>f.type==="acrobatic"&&(!m||f.kind===m)),l),a.push(...o.filter(g=>g.type==="acrobatic").slice(-1))}if(t.get("moment")==="shot"){let m=Number(t.get("team")||0),g=Number(t.get("skipShots")||0),f=0;Mn(s,x=>x.events.some(_=>_.type==="shot"&&_.player.team===m)&&f++>=g,l);let v=o.filter(x=>x.type==="shot").slice(-1),y=o.filter(x=>x.type==="acrobatic"&&v.length&&x.player===v[0].player&&x.at===v[0].at);a.push(...v,...y)}let p=Number(t.get("extra")||0);for(let m=0;m<p;m++)Dn(s,St,null),s.events.length=0}else if(n==="goal"){let u=Number(t.get("nth")||1),p=0,m=Number(t.get("team")||0),g=t.get("kind");Mn(s,v=>(v.events.some(y=>y.type==="goal"&&y.team===m&&(!g||y.record.kind===g))&&(p+=1),p>=u),l),a.push(...o.filter(v=>v.type==="goal"));let f=Number(t.get("after")||30);for(let v=0;v<f;v++)Dn(s,St,null),s.events.length=0}else if(n==="shot"){let u=c||50;Mn(s,p=>p.half===2&&xi(p)>=u&&p.phase==="play",l),Mn(s,p=>{let m=p.ball.owner;if(!m||m.team!==0||m.isKeeper||p.phase!=="play")return!1;let g=p.teams[0].dir*F.halfLength,f=Math.hypot(g-m.x,m.z);return f<24&&f>15},l),s.freezeAI=!0}else if(n==="press"){let u=c||60;Mn(s,p=>p.half===2&&xi(p)>=u&&p.phase==="play",l),Mn(s,p=>{let m=p.ball.owner;if(!m||m.team!==1||m.isKeeper||p.phase!=="play")return!1;let g=(m.x+F.halfLength*p.teams[1].dir)*p.teams[1].dir;return g>24&&g<44},l),s.teams[0].tactic=2,s.teams[0].pressCall=3.5,a.push({type:"tactic",team:0,tactic:2})}else if(n==="fulltime"){Mn(s,u=>u.phase==="fulltime",l),a.push(...o.filter(u=>u.type==="fulltime"));for(let u=0;u<30;u++)Dn(s,St,null),s.events.length=0}let h=null,d="";if(i!==null&&(n==="fulltime"||n==="bracket")){let u=Gv(Number(i));if(h=u.cup,n==="fulltime"||t.get("played")==="1"){n==="bracket"&&Mn(s,g=>g.phase==="fulltime",null);let p=h.round,m=Nr(h,s.teams[0].score,s.teams[1].score,u.rng);d=Ls(h,m,p)}}return{world:s,events:a,cup:h,cupLine:d}}var Pr=360,Vv=["x","z","vx","vz","facing","stride","sprinting","kickAnim","kickFoot","state","stateTime","celebrate"];function pf(n){return{frames:new Array(Pr),head:0,count:0,playing:!1,t:0,from:0,length:0,scorer:-1,ghost:Wv(n)}}function Wv(n){let e=n.players.map(t=>({...t,dive:null}));return{...n,players:e,teams:n.teams,ball:{...n.ball,owner:null,netHit:null},phase:"replay",controlled:null,autopilot:!0}}function ff(n,e){let t=e.ball,i={ball:[t.x,t.y,t.z,t.vx,t.vy,t.vz,t.roll,t.rollAxisX,t.rollAxisZ],net:t.netHit?{...t.netHit}:null,players:e.players.map(r=>{let s={};for(let a of Vv)s[a]=r[a];return s.dive=r.dive?{...r.dive}:null,s})};n.frames[n.head]=i,n.head=(n.head+1)%Pr,n.count=Math.min(Pr,n.count+1)}function mf(n,e,t=3.6){let i=Math.min(n.count,Math.round(t*60));if(i<60)return!1;n.playing=!0,n.t=0,n.length=i,n.from=(n.head-i+Pr)%Pr;let r=e.lastShot&&e.lastShot.player;return n.scorer=r?e.players.indexOf(r):-1,n.goalSide=Math.sign(e.ball.x)||1,!0}function Xv(n,e){let t=n.frames[(n.from+e)%Pr];if(!t)return;let i=n.ghost,[r,s,a,o,l,c,h,d,u]=t.ball;Object.assign(i.ball,{x:r,y:s,z:a,vx:o,vy:l,vz:c,roll:h,rollAxisX:d,rollAxisZ:u,netHit:t.net}),t.players.forEach((p,m)=>Object.assign(i.players[m],p))}function gf(n,e){if(!n.playing)return null;n.t+=e*.45;let t=Math.floor(n.t/St);return t>=n.length?(n.playing=!1,null):(Xv(n,t),n.ghost)}function vf(n){let e=n.ghost,t=n.scorer>=0?e.players[n.scorer]:e.ball,i=n.goalSide*F.halfLength,r=(t.x*.5+e.ball.x*.5)*.6+i*.4,s=(t.z*.5+e.ball.z*.5)*.7,a=s>0?1:-1;return{eye:new b(r-n.goalSide*6,4.2,s+a*15),focus:new b(r+n.goalSide*2,1,s),fov:42}}function yf(n){n.playing=!1}var bf=document.getElementById("stage"),bn=document.getElementById("hud"),Sn=document.getElementById("screens"),ot=new URLSearchParams(location.search),Sh=$p(bf),jv=Jp(bf),jt=af(),$n={mode:0,team:0,rival:1,formation:null,difficulty:2,length:1},Ot=null,Th=null,Ee=null,ze=null,Nt=null,Ir=!1,yo=0,xf=performance.now(),Yn=0,_f=null,Jt=null,Ss=0,Mf=0;function Ah(){ze&&Zp(ze,window.innerWidth,window.innerHeight)}window.addEventListener("resize",Ah);function Rh(n){Ee=n,ze&&ze.scene.traverse(e=>{e.geometry&&e.geometry.dispose()}),ze=Kp(Sh,Ee),Nt=yh(bn,Ee),Jt=pf(Ee),Ss=0,Ah(),Ir=!1,yo=0}function xo(){Tt.realSecondsPerHalf=xh[$n.length].seconds;let n=Object.keys(Ln)[$n.difficulty],e=Ot!==null,t=e?gi(Ot):$n.rival,i=Hr({seed:Math.random()*1e9|0,humanTeam:0,clubs:[$n.team,t],formations:[$n.formation,null],difficulty:n,cupRound:e?hn[Ot.round]:null});Rh(i),Sn.innerHTML="",bn.style.visibility="",Cr(jt,1)}function qv(){Th=ei(Math.random()*1e9|0),Ot=Ps($n.team,Th),Eh()}function Eh(){bn.style.visibility="hidden",_h(Sn,Ot,()=>xo(),()=>{Ot=null,Ts()})}function Yv(n){if(n!==Ee||Ee.autopilot||Ee.resultShown)return;Ee.resultShown=!0,bn.style.visibility="hidden";let e=Ot?Ot.round:0,t=Ot?Nr(Ot,Ee.teams[0].score,Ee.teams[1].score,Th):null;t?go(Sn,Ee,{label:"CONTINUE \u25B6",onNext:Eh},()=>{Ot=null,Ts()},Ls(Ot,t,e),Ot):Ot?Eh():go(Sn,Ee,{label:"REMATCH",onNext:xo},()=>Ts())}function $v(n){for(let e of n)e.type==="pass"?bh(jt,e.lofted?.6:.3):e.type==="shot"?bh(jt,.7+e.power*.3):e.type==="goal"?(hf(jt),setTimeout(()=>Cr(jt,1),900)):e.type==="setpiece"||e.type==="kickoff"?Cr(jt,1):e.type==="halftime"?Cr(jt,2):e.type==="fulltime"&&Cr(jt,3);Ee.ball.hitWoodwork>.55&&Mf<=.55&&cf(jt),Mf=Ee.ball.hitWoodwork}var sn={samples:0,total:0,level:0};function Kv(n){if(!ze||sn.level>=3||(sn.samples+=1,sn.total+=n,sn.samples<150))return;let e=sn.total/sn.samples;sn.samples=0,sn.total=0,!(e<1/28)&&(sn.level+=1,sn.level===1&&Sh.setPixelRatio(1),sn.level===2&&(Sh.shadowMap.type=Gd,ze.scene.traverse(t=>{t.isDirectionalLight&&t.shadow.map&&(t.shadow.mapSize.set(2048,2048),t.shadow.map.dispose(),t.shadow.map=null)})),sn.level===3&&(ze.crowd.arms.visible=!1),Ah())}function wh(n){let e=Math.min(.1,(n-xf)/1e3);if(xf=n,Yn+=e,Kv(e),Ee&&ze){{let i=Qp(jv,ze.camera,St);if(i.pause&&Ee.phase!=="fulltime"&&Sf(),i.mute&&lf(jt,!jt.muted),i.camera){let s=uo.indexOf(ze.director.mode);ze.director.mode=uo[(s+1)%uo.length],_n(Nt,Yn,Xp[ze.director.mode].toUpperCase(),"Camera","",1)}_f=i,Ss&&Yn>=Ss&&Ee.phase==="goal"&&(Ss=0,mf(Jt,Ee,4.2)&&(Object.assign(Jt.ghost,{half:Ee.half,halfClock:Ee.halfClock}),ze.director.override=()=>vf(Jt),ze.director.snap=!0,Nt.replay.style.display="",Nt.bannerUntil=0,Nt.banner.innerHTML="")),Jt&&Jt.playing&&(i.pass||i.tackle||i.loft||i.switch||i.shootDown)&&yf(Jt);let r=Jt&&Jt.playing?gf(Jt,e):null;if(Jt&&!Jt.playing&&Nt.replay.style.display===""&&(Nt.replay.style.display="none",ze.director.override=null,ze.director.snap=!0),r){bs(ze,r,Yn,e,null),fo(Nt,Ee,Yn),requestAnimationFrame(wh);return}if(!Ir){yo+=e;let s=!0;for(;yo>=St;){Dn(Ee,St,s?i:{...i,pass:!1,loft:!1,slide:!1,tackle:!1,press:!1,switch:!1,skill:!1,flick:!1,shootUp:!1,tactic:null}),s=!1,yo-=St,ff(Jt,Ee);let a=Ee.events.splice(0);if(a.some(o=>o.type==="goal")&&(Ss=Yn+1.3),po(ze,Ee,a),mo(Nt,Ee,a,Yn),$v(a),a.some(o=>o.type==="fulltime")){let o=Ee;setTimeout(()=>Yv(o),2200)}}}}bs(ze,Ee,Yn,e,_f),fo(Nt,Ee,Yn);let t=ze.goalFlash>0?Math.min(1,ze.goalFlash/2):0;uf(jt,Math.max(ze.crowd.excite[0],ze.crowd.excite[1]),t)}requestAnimationFrame(wh)}function Sf(){Ir=!Ir,Ir?sf(Sn,()=>Sf(),()=>{Ir=!1,Ts()}):Sn.innerHTML=""}function Ts(){Ot=null,Tt.realSecondsPerHalf=150;let n=Hr({seed:7,humanTeam:0});n.autopilot=!0,Rh(n),bn.innerHTML="",Nt=yh(bn,n),bn.style.visibility="hidden",rf(Sn,$n,()=>{$n.mode===1?qv():(Ot=null,xo())})}window.floodlightDerby={world:()=>Ee,view:()=>ze};window.addEventListener("pointerdown",()=>Mh(jt));window.addEventListener("keydown",()=>Mh(jt));function Zv(n){let e=Number(ot.get("seed")||1),t=df(n,e,ot);Rh(t.world);let i=ot.get("cam");if(i&&(ze.director.mode=i),ze.director.holdCentre=ot.get("centre")==="1",ze.director.goalView=ot.get("goalview")||"goal",ze.director.actionDistance=Number(ot.get("adist")||5.5),ze.director.actionHeight=Number(ot.get("aheight")||2.6),ot.get("eye")){let[l,c,h]=ot.get("eye").split(",").map(Number),[d,u,p]=(ot.get("look")||"0,0,0").split(",").map(Number),m=Number(ot.get("fov")||40);ze.director.override=()=>({eye:new b(l,c,h),focus:new b(d,u,p),fov:m})}po(ze,Ee,t.events),mo(Nt,Ee,t.events,0);let r=null;if(n==="press"&&!i&&(ze.director.mode="player"),n==="shot"){let l=Ee.controlled,c=Ee.teams[0].dir*F.halfLength;Ee.charge=Number(ot.get("charge")||.78),r={aim:{x:c,z:l.z>0?-2.6:2.6}},l.facing=Math.atan2(r.aim.z-l.z,r.aim.x-l.x),ot.get("mentality")&&(Ee.teams[0].tactic=Number(ot.get("mentality"))),Ee.teams[0].pressCall=0,ze.director.mode=i||"player"}let s=Number(ot.get("warm")||40),a=Number(ot.get("live")||0),o=0;for(let l=0;l<s;l++){if(o+=St,l>=s-a){Dn(Ee,St,null);let c=Ee.events.splice(0);po(ze,Ee,c),mo(Nt,Ee,c,o)}ze.director.snap=!0,bs(ze,Ee,o,St,r)}for(let l=0;n==="press"&&Ee.teams[0].pressers.size===0&&l<30;l++)o+=St,Dn(Ee,St,null),Ee.events.length=0,bs(ze,Ee,o,St,r);fo(Nt,Ee,o),n==="fulltime"&&(bn.style.visibility="hidden",go(Sn,Ee,{label:t.cupLine?"CONTINUE \u25B6":"REMATCH",onNext:()=>{}},()=>{},t.cupLine,t.cup)),n==="bracket"&&(bn.style.visibility="hidden",_h(Sn,t.cup,()=>{},()=>{})),document.body.classList.add("shot"),ot.get("hint")==="0"&&(Nt.hint.style.display="none"),ot.get("card")==="0"&&(Nt.card.style.visibility="hidden"),ot.get("radar")==="0"&&(bn.querySelector(".radar").style.display="none"),requestAnimationFrame(()=>requestAnimationFrame(()=>{window.__shotReady=!0}))}async function Jv(){await bp(),ot.get("shot")?Zv(ot.get("shot")):(ot.get("mode")&&($n.mode=Number(ot.get("mode"))),Ts(),ot.get("autoplay")&&(Sn.innerHTML="",bn.style.visibility="",xo()),setTimeout(()=>{window.__shotReady=!0},2500),requestAnimationFrame(wh)),document.body.setAttribute("data-game-ready","true")}Jv().catch(n=>{console.error(n),Sn.innerHTML='<div class="screen"><div class="panel">No se ha podido iniciar el f\xFAtbol 3D. Se necesita WebGL 2.</div></div>'});})();
/**
 * @license
 * Copyright 2010-2024 Three.js Authors
 * SPDX-License-Identifier: MIT
 */
