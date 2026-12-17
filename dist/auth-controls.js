export function setupAuthControls({arcade,$,isBusy,onPending,notify,errorMessage,beforeLogout,userAgent=''}) {
  let pending=false;
  const show=()=>{if(!$('loginDialog').open)$('loginDialog').showModal();};
  const setPending=value=>{
    pending=value;$('loginButton').disabled=$('welcomeLogin').disabled=$('syncLoginButton').disabled=value;
    $('laterLogin').disabled=value;$('welcomeLogin').textContent=value?'正在同步登入…':'Google 登入';onPending(value);
  };
  const refresh=()=>{
    const sessions=arcade.sessions(),primary=arcade.auth.currentUser;
    const subject=primary?.providerData?.find(p=>p.providerId==='google.com')?.uid;
    const ready=Boolean(subject)&&sessions.every(s=>s.googleSubject===subject);
    const loading=sessions.some(s=>s.loading),failed=sessions.some(s=>s.errorCode);
    $('syncLoginButton').hidden=!primary||ready;
    $('arcadeAuthStatus').textContent=primary?(ready?'三款遊戲已登入，可直接切換':loading?'5PK 已登入；正在確認其他遊戲登入，可先玩本遊戲。':failed?'5PK 已登入；其他遊戲連線未完成，可按「同步三款登入」重試。':'目前已登入 5PK；按「同步三款登入」完成其他遊戲登入。'):'Google 登入後可同步三款遊戲；積分各自保存。';
  };
  const login=()=>{
    if(pending||isBusy())return;
    show();
    if(/Line\/|FBAN|FBAV|Instagram/i.test(userAgent)){$('loginStatus').textContent='請在右上角選單選擇「以外部瀏覽器開啟」，再用 Chrome 或 Safari 登入。';return;}
    setPending(true);$('loginStatus').textContent='請選擇 Google 帳號，完成後會同步三款遊戲登入。';
    // Keep this direct call in the click handler, before any await.
    let operation;try{operation=arcade.signIn();}catch(error){operation=Promise.reject(error);}
    return Promise.resolve(operation).then(()=>{
      $('loginDialog').close();notify('三款遊戲登入完成','可從上方切換遊戲，積分各自保存');
    }).catch(error=>{show();$('loginStatus').textContent=errorMessage(error);notify('登入同步未完成',errorMessage(error));})
      .finally(()=>{setPending(false);refresh();});
  };
  $('loginButton').onclick=show;$('welcomeLogin').onclick=login;$('syncLoginButton').onclick=login;
  $('laterLogin').onclick=()=>{if(!pending)$('loginDialog').close();};
  $('loginDialog').addEventListener('cancel',event=>{if(pending)event.preventDefault();});
  $('logoutButton').onclick=()=>{
    if(pending||isBusy())return;
    setPending(true);beforeLogout();
    return arcade.signOutAll().catch(error=>{show();$('loginStatus').textContent=errorMessage(error);notify('登出未完成',errorMessage(error));})
      .finally(()=>{setPending(false);refresh();});
  };
  arcade.watch(refresh);refresh();setPending(false);
  return {onUser(nextUser){
    refresh();
    if(!nextUser){if(!pending)$('loginStatus').textContent='按下 Google 登入即可開始，遊戲進度會自動儲存。';show();}
    else if(!pending&&$('loginDialog').open)$('loginDialog').close();
  }};
}
