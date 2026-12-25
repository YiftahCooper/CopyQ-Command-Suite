#Requires -Version 7.2
[CmdletBinding()]
param(
    [ValidateSet('Window','Preview','Install','Verify','ExportProfile','Restore')][string] $Mode='Window',
    [string] $ProfilePath, [string] $ReceiptPath, [switch] $ConfirmInstall,
    [switch] $UiSmokeTest, [switch] $JustUpdated
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Import-Module (Join-Path $root 'modules/CopyQ.Setup.psm1') -Force
$principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $UiSmokeTest -and $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {throw 'NORMAL_USER_REQUIRED: Run Setup as your normal Windows user, not as administrator.'}
if ($Mode -eq 'Window') {
    Import-Module (Join-Path $root 'modules/CopyQ.SetupWindow.psm1') -Force
    $window=New-CopyQSetupWindow $root -JustUpdated:$JustUpdated
    if ($UiSmokeTest) {[pscustomobject]@{Commands=$window.Grid.Rows.Count;Title=$window.Title.Text};$window.Form.Dispose();return}
    'CopyQ Command Suite Setup is open in its own window. Leave this one open until you are done.'
    [void]$window.Form.ShowDialog();$window.Form.Dispose()
    if ($window.Restart) {
        # A new process, because this one still has the old version loaded.
        & (Get-Process -Id $PID).Path -NoLogo -NoProfile -STA -File $PSCommandPath -JustUpdated
        exit $LASTEXITCODE
    }
    return
}
$context=New-CopyQSetupContext -Root $root
if ($Mode -eq 'ExportProfile') {
    if (-not $ProfilePath) { throw 'PROFILE_PATH_REQUIRED' }
    Save-CopyQSetupProfile (Export-CopyQSetupProfile $context) $ProfilePath
    'PROFILE_EXPORTED';return
}
if ($Mode -eq 'Restore') {
    if (-not $ConfirmInstall -or -not $ReceiptPath) { throw 'RESTORE_CONFIRMATION_REQUIRED' }
    Restore-CopyQSetupCommands $context $ReceiptPath | ConvertTo-Json;return
}
$profile=if ($ProfilePath) {Read-CopyQSetupProfile $ProfilePath} else {New-CopyQSetupProfile}
if ($Mode -eq 'Verify') {Test-CopyQSetupInstallation $context $profile | ConvertTo-Json -Depth 8;return}
$preview=Get-CopyQSetupPreview $context $profile
if ($Mode -eq 'Preview') {
    $preview | Select-Object added,updated,unchanged,removed,replacedProtection,keptDisabled,keptGlobalOff,preserved,selected,needsRestart,missingDependencies,packageDigest | ConvertTo-Json -Depth 5
    return
}
if (-not $ConfirmInstall) {throw 'INSTALL_CONFIRMATION_REQUIRED'}
Install-CopyQSetupSelection $context $preview | ConvertTo-Json
