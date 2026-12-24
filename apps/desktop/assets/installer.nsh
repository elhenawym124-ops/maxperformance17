; Custom NSIS cleanup script for MaxP Workspace
; Automatically removes legacy shortcuts and directories from older versions (MaxP Monitor)
; MaxP Agent Studio is a separate product (apps/agent-desktop) that lives beside this one: never remove its files here.

!macro customInstall
  ; Remove legacy desktop shortcuts from previous naming iterations
  Delete "$DESKTOP\MaxP Monitor.lnk"
  Delete "$DESKTOP\MaxP Desktop Monitor.lnk"

  ; Remove legacy Start Menu shortcuts
  Delete "$SMPROGRAMS\MaxP Monitor.lnk"
  Delete "$SMPROGRAMS\MaxP Desktop Monitor.lnk"

  ; Remove legacy installation directories if they exist
  RMDir /r "$LOCALAPPDATA\Programs\maxp-monitor"
!macroend
