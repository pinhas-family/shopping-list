import {FIREBASE_CONFIG} from './firebase-config.js';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,onAuthStateChanged,EmailAuthProvider,reauthenticateWithCredential} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getFirestore,getDocFromServer,setDoc,updateDoc,doc} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
const $=id=>document.getElementById(id);
const app=initializeApp(FIREBASE_CONFIG), auth=getAuth(app),db=getFirestore(app);
const pilot=doc(db,'householdPilot','blank');
let session=0,house=null;
const note=(msg,error=false)=>{$('message').textContent=msg;$('message').classList.toggle('error',error);};
function render(data){
 house=data;
 $('houseState').textContent=!house?'עוד לא נוצר משק בית לניסיון.':house.active?'משק הבית פעיל.':'משק הבית מושהה.';
 $('save').textContent=house?'שמירת שם':'יצירת משק בית';$('houseName').value=house?.name||'';
 $('toggle').hidden=!house;$('toggle').textContent=house?.active?'השהיה':'הפעלה מחדש';
}
async function load(user){
 const at=++session; note('');$('pilot').hidden=true;$('reauth').hidden=true;$('authForm').reset();render(null);
 if(!user){$('access').textContent='כדי להיכנס לניהול, התחברו קודם באפליקציית הקניות.';return;}
 try{
  const [profile,token]=await Promise.all([getDocFromServer(doc(db,'householdPilotAccess',user.uid)),user.getIdTokenResult()]);
  if(at!==session||auth.currentUser!==user)return;
  const grant=profile.data();
  if(grant?.active!==true || !Number.isInteger(grant.minAuthTime)){$('access').textContent='לחשבון הזה אין הרשאה לניהול משקי הבית.';return;}
  if(Number(token.claims.auth_time)<grant.minAuthTime){$('access').textContent='נדרש אימות כניסה לפני ניהול משקי הבית.';$('reauth').hidden=false;return;}
  const snapshot=await getDocFromServer(pilot);
  if(at!==session||auth.currentUser!==user)return;
  render(snapshot.data());$('access').textContent='גרסת ניסיון · ניהול משק בית ריק בלבד';$('pilot').hidden=false;
 }catch{if(at===session)$('access').textContent='לא ניתן לבדוק הרשאות כרגע. נסו שוב עם חיבור לאינטרנט.';}
}
async function work(fn,btn,label){
 const at=session; btn.disabled=true;
 try{await fn();if(at===session){await load(auth.currentUser);if(!$('pilot').hidden)note(label);}}
 catch{if(at===session)note('השינוי לא נשמר. בדקו את החיבור וההרשאה.',true);}
 finally{btn.disabled=false;}
}
$('authForm').onsubmit=async e=>{
 e.preventDefault();const user=auth.currentUser,password=$('password').value,at=session;
 $('authForm').reset();if(!user?.email)return;
 e.submitter.disabled=true;
 try{await reauthenticateWithCredential(user,EmailAuthProvider.credential(user.email,password));await user.getIdToken(true);if(at===session)await load(user);}
 catch{if(at===session)note('לא הצלחנו לאמת את הכניסה. בדקו את הסיסמה של אפליקציית הקניות.',true);}
 finally{e.submitter.disabled=false;}
};
$('houseForm').onsubmit=e=>{
 e.preventDefault(); const name=$('houseName').value.trim(); if(!name||$('pilot').hidden)return;
 const exists=!!house;
 work(()=>exists?updateDoc(pilot,{name}):setDoc(pilot,{name,active:true}),e.submitter,exists?'שם משק הבית נשמר.':'משק הבית הריק נוצר.');
};
$('toggle').onclick=()=>{if(house&&!$('pilot').hidden)work(()=>updateDoc(pilot,{active:!house.active}),$('toggle'),'מצב משק הבית עודכן.');};
onAuthStateChanged(auth,load);
