; Workshop additions to electron-builder's assisted (wizard) installer.
;  - Installs just for the current user: no administrator prompt, no "all users" choice.
;  - A Shortcuts page: desktop and Start menu shortcuts, each can be unticked.
;  - The uninstaller says plainly that the Workshop's data is KEPT, and refuses
;    electron-builder's --delete-app-data switch outright: that switch removes
;    folders named after the .exe and package (named after the .exe and the package), not the Workshop's real data folder, and the
;    package name is shared with rehearsal builds. Deleting data is only ever
;    done by hand.
; Updating = running a newer installer: it replaces only the program folder.

!include MUI2.nsh ; this file is read before electron-builder includes it
!include LogicLib.nsh
!include nsDialogs.nsh
!include FileFunc.nsh

; ---- just for me ----
; electron-builder looks this hook up as "customInstallmode"; NSIS macro names
; are case-insensitive (checked with makensis 3.0.4.1), so this one is found.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; ---- shortcuts page ----
!ifndef BUILD_UNINSTALLER
  Var WorkshopDesktopBox
  Var WorkshopStartMenuBox
  Var WorkshopWantDesktop
  Var WorkshopWantStartMenu

  Function WorkshopShortcutsPage
    ${If} $WorkshopWantDesktop == ""
      StrCpy $WorkshopWantDesktop ${BST_CHECKED}
      StrCpy $WorkshopWantStartMenu ${BST_CHECKED}
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "Shortcuts" "Where would you like to open ${PRODUCT_NAME} from?"
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateLabel} 0 0 100% 20u "Untick any shortcut you don't want. You can always find the app in its install folder."
    Pop $0
    ${NSD_CreateCheckbox} 0 30u 100% 12u "Desktop shortcut"
    Pop $WorkshopDesktopBox
    ${NSD_SetState} $WorkshopDesktopBox $WorkshopWantDesktop
    ${NSD_CreateCheckbox} 0 48u 100% 12u "Start menu shortcut"
    Pop $WorkshopStartMenuBox
    ${NSD_SetState} $WorkshopStartMenuBox $WorkshopWantStartMenu
    nsDialogs::Show
  FunctionEnd

  Function WorkshopShortcutsLeave
    ${NSD_GetState} $WorkshopDesktopBox $WorkshopWantDesktop
    ${NSD_GetState} $WorkshopStartMenuBox $WorkshopWantStartMenu
  FunctionEnd
!endif

!macro customPageAfterChangeDir
  Page custom WorkshopShortcutsPage WorkshopShortcutsLeave
!macroend

; electron-builder has just made both shortcuts; take away any she unticked.
; (A silent install never shows the page, so it keeps both.)
!macro customInstall
  ${If} $WorkshopWantDesktop == ${BST_UNCHECKED}
    WinShell::UninstShortcut "$newDesktopLink"
    Delete "$newDesktopLink"
  ${EndIf}
  ${If} $WorkshopWantStartMenu == ${BST_UNCHECKED}
    WinShell::UninstShortcut "$newStartMenuLink"
    Delete "$newStartMenuLink"
    StrCpy $launchLink "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${EndIf}
!macroend

; ---- uninstalling keeps her data ----
!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Uninstall ${PRODUCT_NAME}"
  !define MUI_WELCOMEPAGE_TEXT "This removes the ${PRODUCT_NAME} program and its shortcuts.$\r$\n$\r$\nYour Workshop data is KEPT: your projects list, saved chats, its notes and settings stay in$\r$\n$APPDATA\${PRODUCT_NAME}$\r$\nso reinstalling picks up where you left off.$\r$\n$\r$\nYour own project folders are never touched.$\r$\n$\r$\nClick Next to continue."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend

!macro customUnInit
  ClearErrors
  ${GetParameters} $R0
  ${GetOptions} $R0 "--delete-app-data" $R1
  ${IfNot} ${Errors}
    ${IfNot} ${Silent}
      MessageBox MB_OK|MB_ICONEXCLAMATION "This uninstaller never deletes ${PRODUCT_NAME} data, so nothing was uninstalled.$\r$\n$\r$\nTo remove the program, uninstall it normally (your data is kept in $APPDATA\${PRODUCT_NAME}). If you also want the data gone, delete that folder yourself afterwards; it can't be undone."
    ${EndIf}
    SetErrorLevel 2
    Quit
  ${EndIf}
  ClearErrors
!macroend
