; Inno Setup script for Icon Studio.
; Build with:  iscc packaging\windows\installer.iss
; Expects the PyInstaller output in dist\Icon Studio\ (from scripts\package.py).

#define AppName "Icon Studio"
#define AppVersion "1.0.0"
#define AppPublisher "Icon Studio contributors"
#define AppExe "Icon Studio.exe"
#define ProjectRoot AddBackslash(SourcePath) + "..\.."
#define SourceDir ProjectRoot + "\dist\Icon Studio"

[Setup]
AppId={{B7E2C4A1-3F5D-4E8B-9A6C-2D1F0E8B7A54}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
OutputDir={#ProjectRoot}\dist\installer
OutputBaseFilename=IconStudio-Setup-{#AppVersion}
SetupIconFile={#ProjectRoot}\data\icons\app_icon.ico
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog
LicenseFile={#ProjectRoot}\LICENSE
UninstallDisplayIcon={app}\{#AppExe}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Shortcuts:"; Flags: unchecked

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExe}"
Name: "{group}\Uninstall {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExe}"; Description: "Launch {#AppName}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Remove only what the installer put here. User projects and presets are kept.
Type: filesandordirs; Name: "{app}\_internal\data"
