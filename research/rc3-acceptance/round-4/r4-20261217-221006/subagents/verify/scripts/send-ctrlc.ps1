param([Parameter(Mandatory=$true)][int]$TargetPid)
$src = @'
using System;
using System.Runtime.InteropServices;
public static class R4CtrlSender {
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GenerateConsoleCtrlEvent(uint ctrlEvent, uint groupId);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);
  public static int Send(uint pid) { FreeConsole(); if (!AttachConsole(pid)) return -1; SetConsoleCtrlHandler(IntPtr.Zero, true); bool ok = GenerateConsoleCtrlEvent(0, 0); System.Threading.Thread.Sleep(500); FreeConsole(); return ok ? 0 : -2; }
}
'@
Add-Type -TypeDefinition $src
exit ([R4CtrlSender]::Send([uint32]$TargetPid))
