!macro customInstall
  ; Register protocol handler
  WriteRegStr HKCU "Software\Classes\downtube" "" "URL:DownTube Protocol"
  WriteRegStr HKCU "Software\Classes\downtube" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\downtube\shell\open\command" "" '"$INSTDIR\DownTube.exe" "%1"'
!macroend

!macro customUnInstall
  ; Remove protocol handler
  DeleteRegKey HKCU "Software\Classes\downtube"
!macroend
