export function welcome(doc=document){
 const root=doc.getElementById('root'), visible=e=>e.checkVisibility({opacityProperty:true,visibilityProperty:true})&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0
 const list=(parent,q)=>Array.from(parent.querySelectorAll(q)).filter(visible)
 const dialogs=list(doc,'[role="dialog"],[role="alertdialog"],[aria-modal="true"],dialog[open]')
 const state={dialogs:dialogs.length,inert:root?.inert,at:Date.now()}
 if(!root||doc.visibilityState!=='visible')return {...state,error:'root'}
 if(!dialogs.length)return {...state,clear:root.inert===false&&!list(doc,'body > [role="presentation"] h2').length}
 const [d]=dialogs
 if(dialogs.length!==1||root.contains(d)||!d.matches('body > [role="presentation"] > [role="dialog"][aria-modal="true"]'))return {...state,error:'portal'}
 const headings=list(d,'h2'),buttons=list(d,'button,[role="button"],input[type="button"],input[type="submit"]')
 const title=headings[0]?.innerText.trim(),button=buttons[0],label=button?.innerText?.trim()
 Object.assign(state,{title,buttons:buttons.length,label})
 if(headings.length!==1||!/^(预览版说明|Preview notice)$/i.test(title)||d.getAttribute('aria-label')!==title)return {...state,error:'title'}
 if(/审批|权限|授权|允许|批准|拒绝|同意|permission|approval|approve|authorize|allow once|r15_noop_guarded/i.test(d.innerText)||d.querySelector('[data-approval-key],[data-question-key]'))return {...state,error:'sensitive'}
 if(buttons.length!==1||!button.matches('button')||!/^(继续|Continue)$/i.test(label)||button.getAttribute('aria-label')&&button.getAttribute('aria-label')!==label)return {...state,error:'button'}
 if(button.disabled||button.closest('[inert],[aria-disabled="true"],:disabled'))return {...state,disabled:true}
 const r=button.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2
 if(!button.contains(doc.elementFromPoint(x,y)))return {...state,error:'hit'}
 return {...state,x,y,hit:true}
}
export function markers(s){
 const guard=(k,title)=>({title:title+s,ws:'R15 Workspace A',callId:'call_'+k+'_'+s,label:'Label-'+k+'-'+s,reason:'Reason-'+k+'-'+s})
 return {A:guard('A','MultiSessA'),C:guard('C','AllowOnce'),B:{title:'MultiSessB'+s,ws:'R15 Workspace B',callId:'call_B_'+s,id:'qb_'+s,question:'Question-B-'+s,answer:'ANS_'+s,done:'DONE_'+s}}
}
export function prompt(x){
 const spec=x.question?{name:'ask_user_question',arguments:{questions:[{id:x.id,question:x.question,header:'R15 Confirm',options:[{label:x.answer,description:'Expected answer'},{label:'WRONG_OPTION',description:'Distractor'}]}]}}:{name:'r15_noop_guarded',arguments:{label:x.label,reason:x.reason}}
 const extra=x.question?`[QUESTION_ID:${x.id}] [EXPECT_ANSWER:${x.answer}] [DONE_MARKER:${x.done}] `:''
 return `[TITLE:${x.title}] [CALL_ID:${x.callId}] [DELAY_MS:1600] ${extra}[CALL_B64:${Buffer.from(JSON.stringify(spec)).toString('base64')}]`
}
export function dom(action,x,move){
 const text=e=>(e.innerText||'').trim(),aria=e=>e.getAttribute('aria-label')||''
 const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&e.getBoundingClientRect().width>0
 const list=(q,root=document)=>[...root.querySelectorAll(q)].filter(visible)
 const buttons=list('button'),sessions=list('[data-row-key^="session:"]'),workspaces=list('[data-row-key^="workspace:"]')
 const current=sessions.filter(e=>e.getAttribute('aria-selected')==='true')
 const selected=current.map(e=>e.dataset.rowKey.slice(8))
 const approval=list('[data-approval-key]'),questions=list('[data-question-key]'),editor=list('[data-composer-input][contenteditable="true"]')
 const send=buttons.filter(e=>/^(发送消息|Send message)$/i.test(aria(e))),stop=buttons.filter(e=>/^(停止生成|停止回复|Stop generation|Stop generating|Stop)$/i.test(aria(e)))
 const content=document.body?.innerText||''
 if(action==='snapshot')return {at:Date.now(),online:navigator.onLine,boot:!!window.__DSH_BOOT__,spy:window.__histRead?.(),connectionError:/连接异常|连接失败|已断开连接|刷新重试|Connection lost|Connection error|Disconnected/i.test(content),text:content.slice(0,7500),workspaces:workspaces.map(text),sessions:sessions.map(e=>({id:e.dataset.rowKey.slice(8),title:text(e)})),selected,editor:editor.length,send:send.length,stop:stop.length,approval:approval.map(text),questions:questions.map(text),buttons:buttons.map(e=>({aria:aria(e),text:text(e).slice(0,60),disabled:e.disabled}))}
 let matches=[]
 if(action==='workspace')matches=workspaces.filter(e=>e.innerText.includes(x.ws))
 if(action==='new')matches=buttons.filter(e=>e.closest('[data-row-key^="workspace:"]')&&aria(e).includes(x.ws)&&/新建会话|new session/i.test(aria(e)))
 if(action==='editor')matches=editor.filter(e=>!text(e)&&!approval.length&&!questions.length)
 if(action==='send')matches=send.filter(()=>editor.length===1&&text(editor[0])===x.prompt&&!approval.length&&!questions.length)
 if(action==='back')matches=sessions.filter(e=>e.dataset.rowKey==='session:'+x.sessionId && text(e).includes(x.title))
 if(['pending','reject','allow','question','option','submit'].includes(action)){
  if(selected.length!==1||selected[0]!==x.sessionId)return null
  if(x.question){
   if(questions.length!==1||approval.length||!text(questions[0]).includes(x.question))return null
   const q=questions[0],choices=list('button[role=radio]',q),opts=choices.filter(e=>aria(e)===x.answer)
   if(choices.length!==2||opts.length!==1||!choices.some(e=>aria(e)==='WRONG_OPTION'))return null
   if(action==='question')return {visible:true,labels:choices.map(aria)}
   if(action==='option')matches=opts.filter(e=>e.getAttribute('aria-checked')==='false')
   if(action==='submit'&&opts[0].getAttribute('aria-checked')==='true')matches=list('footer button',q).filter(e=>/^(提交|提交答案|提交回答|确认|确定|发送|回答|Submit|Submit answer|Confirm|Answer|Send)$/i.test(text(e)))
  }else{
   if(approval.length!==1||questions.length||!text(approval[0]).includes(x.reason)||!text(approval[0]).includes('r15_noop_guarded'))return null
   const card=approval[0],reject=list('button',card).filter(e=>/^(拒绝|Deny|Reject)$/i.test(text(e))),allow=list('button',card).filter(e=>/^(允许一次|Allow once)$/i.test(text(e)))
   if(reject.length!==1||allow.length!==1||card.getAttribute('aria-busy')==='true')return null
   if(action==='pending')return {visible:true,text:text(card),key:card.dataset.approvalKey}
   matches=action==='reject'?reject:allow
  }
 }
 matches=matches.filter(e=>!e.disabled&&e.getAttribute('aria-disabled')!=='true')
 if(matches.length!==1||document.visibilityState!=='visible')return null
 const el=matches[0];if(move)el.scrollIntoView({block:'center',behavior:'instant'})
 const rect=el.getBoundingClientRect(),a=rect.x+rect.width/2,b=rect.y+Math.min(rect.height/2,36)
 if(!el.contains(document.elementFromPoint(a,b)))return null
 return {x:a,y:b,label:aria(el)||text(el).slice(0,80)}
}
