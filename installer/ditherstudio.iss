; Inno Setup 6 script for Dither Studio.
; Build with tools\build_installer.ps1, which passes /DMyAppVersion=<version>.
; The installer never touches user projects: they live in %APPDATA%\DitherStudio
; and are deliberately left in place on uninstall.

#ifndef MyAppVersion
  #define MyAppVersion "0.0.0"
#endif

#define MyAppName "Dither Studio"
#define MyAppPublisher "Dmitry Papilin"
#define MyAppExeName "DitherStudio.exe"
#define MyAppId "{{8F2C1B7A-6D4E-4A3B-9C21-5E7A0D9B4C11}"

[Setup]
AppId={#MyAppId}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\Dither Studio
DefaultGroupName=Dither Studio
DisableProgramGroupPage=yes
OutputDir=..\release
OutputBaseFilename=DitherStudio-{#MyAppVersion}-setup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; Per-user install by default (no admin prompt, works for portable users).
; At the wizard or with /ALLUSERS the user can request a machine-wide install.
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog commandline
ChangesAssociations=yes
UninstallDisplayIcon={app}\{#MyAppExeName}
VersionInfoVersion={#MyAppVersion}
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppName} installer
LicenseFile=..\LICENSE.txt
SetupLogging=yes
; Code signing is configured on the command line by build_installer.ps1:
;   ISCC.exe /Ssigntool="signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 $f"
; No certificate is bundled and no fake signature is produced.

[Languages]
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "..\dist\DitherStudio\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\USER_GUIDE.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\PACKAGING.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\Руководство пользователя"; Filename: "{app}\USER_GUIDE.md"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Registry]
; .dstudio association (HKCU for per-user, HKLM when installed for all users).
Root: HKA; Subkey: "Software\Classes\.dstudio"; ValueType: string; ValueName: ""; ValueData: "DitherStudio.Project"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\DitherStudio.Project"; ValueType: string; ValueName: ""; ValueData: "Проект Dither Studio"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\DitherStudio.Project\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\{#MyAppExeName},0"
Root: HKA; Subkey: "Software\Classes\DitherStudio.Project\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"" ""%1"""
Root: HKA; Subkey: "Software\Classes\Applications\{#MyAppExeName}\SupportedTypes"; ValueType: string; ValueName: ".dstudio"; ValueData: ""
Root: HKA; Subkey: "Software\Classes\Applications\{#MyAppExeName}\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"" ""%1"""
Root: HKA; Subkey: "Software\DitherStudio"; ValueType: string; ValueName: "InstallDir"; ValueData: "{app}"; Flags: uninsdeletekey

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
; Nothing: user projects and presets are kept on purpose.

[Code]
function InitializeSetup(): Boolean;
begin
  Result := True;
end;
