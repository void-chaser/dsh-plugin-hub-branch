export const png=/^[a-z0-9][a-z0-9_-]{0,47}\.png$/
export function observerFiles(i){return {control:'official-observer-'+i,audit:'runtime-load-'+i+'.json',seq:String(i)}}
export const normal=(r,i)=>r.browserStop?.method==='Browser.close' && r.browserStop.exitCode===0 && r.browserStop.exited && r.stop?.hostExitCode===0 && r.stop.nonceMatch && r.stop.observerCompletion?.pid===r.host.pid && r.stop.observerCompletion.launchSequence===i && r.stop.observerCompletion.outcome==='resolved' && r.stop.observerCompletion.shutdownCode===0 && r.stop.observerCompletion.forcedExit===false
