#Requires -Version 7.2
# No clipboard-history operations. Only Get-CopyQSetupUpdate and
# Update-CopyQSetupPackage use the network, when the user asks for them.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-CopyQTextDigest([string] $Text) {
    [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($Text))).ToLowerInvariant()
}

function Resolve-CopyQPackagePath([string] $Root, [string] $Relative) {
    if ([IO.Path]::IsPathRooted($Relative) -or $Relative -match '(^|[/\\])\.\.([/\\]|$)' -or $Relative.Contains(':')) { throw 'PACKAGE_PATH_INVALID' }
    $base = [IO.Path]::GetFullPath($Root).TrimEnd('/','\') + [IO.Path]::DirectorySeparatorChar
    $resolved = [IO.Path]::GetFullPath((Join-Path $base $Relative))
    if (-not $resolved.StartsWith($base,[StringComparison]::OrdinalIgnoreCase)) { throw 'PACKAGE_PATH_INVALID' }
    return $resolved
}

function New-CopyQSetupProfile {
    param([string[]] $Commands = @('canonical.dispatcher','canonical.undo-delete','canonical.show-frequent'), [string] $PackageDigest = '')
    @{ schema = 1; commands = @($Commands); shortcuts = @{}; packageDigest = $PackageDigest }
}

# Key names as Qt writes them (CopyQ stores them in lower case), plus Qt's long
# spellings. Any single character is a key too, including punctuation.
$script:ShortcutPattern = '^(?:(?:Ctrl|Alt|Shift|Meta|Num)\+)*(?:\S|F(?:[1-9]|[12][0-9]|3[0-5])|' +
    'Space|Tab|Backtab|Backspace|Return|Enter|Esc|Escape|Ins|Insert|Del|Delete|Home|End|Left|Up|Right|Down|' +
    'PgUp|PgDown|Page Up|Page Down|Pause|Print|Print Screen|SysReq|CapsLock|NumLock|ScrollLock|Menu|Help|' +
    'Clear|Select|Execute|Cancel|Printer|Play|Zoom|Sleep|Back|Forward|Stop|Refresh|Search|Favorites|Home Page|' +
    'Volume Down|Volume Mute|Volume Up|Media Play|Media Pause|Media Stop|Media Previous|Media Next|' +
    'Toggle Media Play/Pause|Launch Mail|Launch Media|Launch \([0-9A-H]\))\z'

# Only for shortcuts typed in the window or loaded from a file. Those already
# installed in CopyQ are kept as they are, so they are not judged here.
function Assert-CopyQSetupShortcut($Shortcuts) {
    foreach ($shortcut in $Shortcuts) { if ($shortcut -notmatch $script:ShortcutPattern) { throw "PROFILE_SHORTCUT_INVALID: $shortcut" } }
}

function Assert-CopyQSetupProfile($Profile) {
    if ($Profile -isnot [Collections.IDictionary]) { throw 'PROFILE_INVALID' }
    foreach ($key in $Profile.Keys) { if ($key -notin @('schema','commands','shortcuts','packageDigest')) { throw 'PROFILE_UNKNOWN_FIELD' } }
    if ($Profile.schema -ne 1 -or $Profile.commands -isnot [array] -or $Profile.commands.Count -eq 0) { throw 'PROFILE_INVALID' }
    foreach ($id in $Profile.commands) { if ($id -isnot [string] -or $id -notmatch '^(canonical|moonlander)\.[a-z0-9-]+$') { throw 'PROFILE_COMMAND_INVALID' } }
    if ($Profile.shortcuts -isnot [Collections.IDictionary]) { throw 'PROFILE_SHORTCUT_INVALID' }
    foreach ($id in $Profile.shortcuts.Keys) {
        if ($id -notin $Profile.commands) { throw 'PROFILE_SHORTCUT_UNSELECTED' }
        $entry = $Profile.shortcuts[$id]
        if ($entry -isnot [Collections.IDictionary] -or $entry.Count -ne 2 -or -not $entry.Contains('local') -or -not $entry.Contains('global')) { throw 'PROFILE_SHORTCUT_INVALID' }
        foreach ($scope in @('local','global')) {
            if ($entry[$scope] -isnot [array]) { throw 'PROFILE_SHORTCUT_INVALID' }
            foreach ($shortcut in $entry[$scope]) { if ($shortcut -isnot [string]) { throw 'PROFILE_SHORTCUT_INVALID' } }
        }
    }
    if ($Profile.packageDigest -and $Profile.packageDigest -notmatch '^[a-f0-9]{64}$') { throw 'PROFILE_DIGEST_INVALID' }
}

function Save-CopyQSetupProfile($Profile, [string] $Path) {
    Assert-CopyQSetupProfile $Profile
    [IO.File]::WriteAllText([IO.Path]::GetFullPath($Path), ($Profile | ConvertTo-Json -Depth 8), [Text.UTF8Encoding]::new($false))
}

function Read-CopyQSetupProfile([string] $Path) {
    if ((Get-Item -LiteralPath $Path).Length -gt 1MB) { throw 'PROFILE_TOO_LARGE' }
    try { $profile = Get-Content -LiteralPath $Path -Raw | ConvertFrom-Json -AsHashtable } catch { throw 'PROFILE_JSON_INVALID' }
    # Profiles saved before translation was dropped may still name its region.
    if ($profile -is [Collections.IDictionary]) { $profile.Remove('azureRegion') }
    Assert-CopyQSetupProfile $profile
    foreach ($entry in $profile.shortcuts.Values) { Assert-CopyQSetupShortcut $entry.local; Assert-CopyQSetupShortcut $entry.global }
    return $profile
}

# Written by the build: when each command, and anything in the package, last changed.
$script:UpdateList = 'manifest/updates.json'

function Get-CopyQSetupPackage([string] $Root) {
    $rootPath = [IO.Path]::GetFullPath($Root)
    $manifest = Get-Content -LiteralPath (Join-Path $rootPath 'manifest/public-commands.json') -Raw | ConvertFrom-Json
    $updates = Get-Content -LiteralPath (Join-Path $rootPath $script:UpdateList) -Raw | ConvertFrom-Json -AsHashtable
    # A Git copy on Windows can have Windows line endings, which CopyQ would keep
    # inside the commands.
    $catalog = @($manifest.commands) + @($manifest.alternatives) | ForEach-Object {
        $path = Resolve-CopyQPackagePath $rootPath $_.output
        [pscustomobject]@{ id=$_.identity; name=$_.name; dependencies=@($_.dependencies); ini=([IO.File]::ReadAllText($path) -replace "`r`n","`n"); path=$_.output
            updated=$(if ($updates.commands.Contains($_.identity)) { $updates.commands[$_.identity].updated }) }
    }
    $digests = [ordered]@{}
    foreach ($entry in $catalog) { $digests[$entry.id] = Get-CopyQTextDigest $entry.ini }
    $identity = @($digests.Keys | ForEach-Object { $_ + ':' + $digests[$_] })
    foreach ($file in @('CopyQ-Setup.cmd','modules/CopyQ.Setup.psm1','scripts/Setup-CopyQ.ps1','scripts/Test-Dependencies.ps1','modules/CopyQ.SetupWindow.psm1','scripts/setup/bridge.js','scripts/setup/command-plan.js')) {
        $identity += $file + ':' + (Get-CopyQTextDigest ([IO.File]::ReadAllText((Join-Path $rootPath $file)) -replace "`r`n","`n"))
    }
    [pscustomobject]@{ Root=$rootPath; Catalog=@($catalog); Retired=@($manifest.retired); Repository=$manifest.repository; Version=$manifest.copyqVersion
        Digest=(Get-CopyQTextDigest ($identity -join "`n")); CommandDigests=$digests; Updates=$updates; Updated=$updates.updated }
}

function New-CopyQSetupContext {
    param([string] $Root = (Split-Path -Parent $PSScriptRoot), [string] $Executable,
          [string] $Session = '', [string] $StateRoot = (Join-Path $env:LOCALAPPDATA 'CopyQCommandSuite/setup'))
    if (-not $Executable) {
        $found = Get-Command copyq.exe -ErrorAction SilentlyContinue
        $Executable = if ($found) { $found.Source } else {
            @((Join-Path $env:ProgramFiles 'CopyQ/copyq.exe'),(Join-Path $env:LOCALAPPDATA 'Programs/CopyQ/copyq.exe')) |
                Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
        }
    }
    if (-not $Executable -or -not (Test-Path -LiteralPath $Executable -PathType Leaf)) { throw 'COPYQ_NOT_INSTALLED' }
    $package = Get-CopyQSetupPackage $Root
    $statePath = [IO.Path]::GetFullPath($StateRoot)
    $repoPrefix = $package.Root.TrimEnd('/','\') + [IO.Path]::DirectorySeparatorChar
    if ($statePath -eq $package.Root -or $statePath.StartsWith($repoPrefix,[StringComparison]::OrdinalIgnoreCase)) { throw 'STATE_MUST_BE_OUTSIDE_PACKAGE' }
    [pscustomobject]@{ Package=$package; Executable=[IO.Path]::GetFullPath($Executable); Session=$Session; StateRoot=$statePath }
}

function Invoke-CopyQSetupProcess($Context, [string[]] $Arguments, [string] $InputText = '', [int] $TimeoutSeconds = 20) {
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = $Context.Executable
    if ($Context.Session) { $start.ArgumentList.Add('-s'); $start.ArgumentList.Add($Context.Session) }
    foreach ($arg in $Arguments) { $start.ArgumentList.Add($arg) }
    $start.UseShellExecute=$false; $start.CreateNoWindow=$true
    $start.RedirectStandardInput=$true; $start.RedirectStandardOutput=$true; $start.RedirectStandardError=$true
    $start.StandardInputEncoding=[Text.UTF8Encoding]::new($false)
    $start.StandardOutputEncoding=[Text.Encoding]::UTF8; $start.StandardErrorEncoding=[Text.Encoding]::UTF8
    $process=[Diagnostics.Process]::new(); $process.StartInfo=$start
    try {
        [void]$process.Start()
        $out=$process.StandardOutput.ReadToEndAsync(); $err=$process.StandardError.ReadToEndAsync()
        $write=$process.StandardInput.WriteAsync($InputText)
        # When CopyQ is not running, the client exits without reading its input.
        # The write then fails, but the exit code and stderr tell the reason.
        if ([Threading.Tasks.Task]::WaitAny([Threading.Tasks.Task[]]@($write),$TimeoutSeconds * 1000) -lt 0) { $process.Kill(); throw 'COPYQ_TIMEOUT' }
        try { $process.StandardInput.Close() } catch [IO.IOException] { }
        if (-not $process.WaitForExit($TimeoutSeconds * 1000)) { $process.Kill(); throw 'COPYQ_TIMEOUT' }
        $stderr=$err.GetAwaiter().GetResult()
        if ($process.ExitCode -ne 0) {
            # The backtrace after the message quotes this script, so ignore it.
            $reason = [regex]::Match(($stderr -split '--- backtrace',2)[0],'COMMAND_STATE_CHANGED|COMMAND_ROUNDTRIP_UNSTABLE|DUPLICATE_IDENTITY|SHORTCUT_CONFLICT[^\r\n]*|NAME_CONFLICT|PROTECTION_CONFLICT|UNKNOWN_COMMAND|PACKAGE_IDENTITY_INVALID')
            if ($reason.Success) { throw $reason.Value }
            # CopyQ exits with 4 when a script fails, and 1 when it cannot connect.
            throw $(if ($process.ExitCode -eq 4) { 'COPYQ_SCRIPT_FAILED' } else { 'COPYQ_REQUEST_FAILED' })
        }
        return $out.GetAwaiter().GetResult().TrimEnd("`r","`n")
    } finally { $process.Dispose() }
}

function Invoke-CopyQSetupBridge($Context, $Request) {
    $json = $Request | ConvertTo-Json -Depth 20 -Compress
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json))
    $program = "var request = JSON.parse(str(fromBase64('$encoded')));`n" +
        [IO.File]::ReadAllText((Join-Path $Context.Package.Root 'scripts/setup/command-plan.js')) + "`n" +
        [IO.File]::ReadAllText((Join-Path $Context.Package.Root 'scripts/setup/bridge.js'))
    Invoke-CopyQSetupProcess $Context @('eval','-') $program | ConvertFrom-Json
}

function Get-CopyQSetupSnapshot($Context) { Invoke-CopyQSetupBridge $Context @{action='snapshot'} }

# Through the Windows shell, as if the user opened CopyQ: it stays open after Setup closes.
function Open-CopyQSetupServer($Context) {
    $start=[Diagnostics.ProcessStartInfo]::new($Context.Executable)
    $start.UseShellExecute=$true; $start.WorkingDirectory=Split-Path -Parent $Context.Executable
    if ($Context.Session) { $start.ArgumentList.Add('-s'); $start.ArgumentList.Add($Context.Session) }
    [Diagnostics.Process]::Start($start).Dispose()
}

function Start-CopyQSetupServer($Context, [scriptblock] $WhileWaiting = {}, [int] $TimeoutSeconds = 30) {
    try { Open-CopyQSetupServer $Context } catch { throw ('COPYQ_START_FAILED: ' + $_.Exception.Message) }
    $clock=[Diagnostics.Stopwatch]::StartNew()
    while ($true) {
        try { Invoke-CopyQSetupProcess $Context @('eval','1') | Out-Null; return } catch {
            if ($_.Exception.Message -notin 'COPYQ_REQUEST_FAILED','COPYQ_TIMEOUT') { throw }
        }
        if ($clock.Elapsed.TotalSeconds -gt $TimeoutSeconds) { throw 'COPYQ_START_FAILED' }
        for ($i=0; $i -lt 10; $i++) { & $WhileWaiting; Start-Sleep -Milliseconds 20 }
    }
}

# The commands in CopyQ, which of them this package would change, and which
# suite commands need a tool that is not on this PC.
function Get-CopyQSetupStatus($Context) {
    $snapshot = Invoke-CopyQSetupBridge $Context @{action='snapshot';catalog=$Context.Package.Catalog}
    $needs = (Get-CopyQSetupDependencyStatus $Context @($Context.Package.Catalog.id)).needs
    [pscustomobject]@{ inventory=@($snapshot.inventory); status=$snapshot.status; needs=$needs }
}

function Split-CopyQSetupRetired($Package, [string[]] $Ids) {
    $retired = @($Package.Retired | ForEach-Object { $_.identity })
    [pscustomobject]@{ commands=@($Ids | Where-Object { $_ -notin $retired }); retired=@($Ids | Where-Object { $_ -in $retired }) }
}

function Get-CopyQSetupPreview($Context, $Profile) {
    Assert-CopyQSetupProfile $Profile
    $version = Invoke-CopyQSetupProcess $Context @('--version')
    if ($version -notmatch '^CopyQ Clipboard Manager v?16\.0\.0(?:\s|$)') { throw 'COPYQ_16_REQUIRED' }
    $fresh = Get-CopyQSetupPackage $Context.Package.Root
    if ($fresh.Digest -ne $Context.Package.Digest) { throw 'PACKAGE_CHANGED' }
    $chosen = Split-CopyQSetupRetired $fresh $Profile.commands
    $preview = Invoke-CopyQSetupBridge $Context @{action='preview';ids=$chosen.commands;retired=$chosen.retired;catalog=$fresh.Catalog;shortcuts=$Profile.shortcuts}
    $preview | Add-Member NoteProperty packageDigest $fresh.Digest
    $dependencyStatus=Get-CopyQSetupDependencyStatus $Context $preview.selected
    $preview | Add-Member NoteProperty missingDependencies @($dependencyStatus.missingDependencies)
    return $preview
}

function Write-CopyQSetupReceipt($Receipt, [string] $Path) {
    $temporary = $Path + '.pending'
    [IO.File]::WriteAllText($temporary, ($Receipt | ConvertTo-Json -Depth 8), [Text.UTF8Encoding]::new($false))
    [IO.File]::Move($temporary,$Path,$true)
}

function Install-CopyQSetupSelection($Context, $Preview) {
    if ((Get-CopyQSetupPackage $Context.Package.Root).Digest -ne $Preview.packageDigest) { throw 'PACKAGE_CHANGED' }
    $current = Get-CopyQSetupSnapshot $Context
    if ($current.native -cne $Preview.before) { throw 'COMMAND_STATE_CHANGED' }
    $dependencyStatus=Get-CopyQSetupDependencyStatus $Context $Preview.selected
    if (-not $dependencyStatus.ready) { throw ('DEPENDENCIES_MISSING: ' + ($dependencyStatus.missingDependencies -join '; ') + '. Prepare these dependencies or deselect their commands, then preview again.') }
    if ($Preview.before -ceq $Preview.candidate) { return [pscustomobject]@{result='unchanged';receipt=$null;selected=$Preview.selected} }
    $attempt = [guid]::NewGuid().ToString('N')
    $directory = Join-Path $Context.StateRoot ('attempt-' + $attempt)
    [void][IO.Directory]::CreateDirectory($directory)
    $receiptPath = Join-Path $directory 'receipt.json'
    $beforePath = Join-Path $directory 'before.ini'; $candidatePath = Join-Path $directory 'candidate.ini'
    [IO.File]::WriteAllText($beforePath,$Preview.before,[Text.UTF8Encoding]::new($false))
    [IO.File]::WriteAllText($candidatePath,$Preview.candidate,[Text.UTF8Encoding]::new($false))
    $receipt = [ordered]@{ schema=1; attempt=$attempt; result='prepared'; packageDigest=$Preview.packageDigest;
        beforeDigest=(Get-CopyQTextDigest $Preview.before); candidateDigest=(Get-CopyQTextDigest $Preview.candidate);
        session=$Context.Session; selected=@($Preview.selected); timestamp=[DateTime]::UtcNow.ToString('o');
        reason=''; next='verify-or-restore'; rollback='available' }
    Write-CopyQSetupReceipt $receipt $receiptPath
    try {
        $after = Invoke-CopyQSetupBridge $Context @{action='apply';expected=$Preview.before;candidate=$Preview.candidate}
        if ($after.native -cne $Preview.candidate) { throw 'INSTALLED_COMMAND_MISMATCH' }
        $readback = Get-CopyQSetupSnapshot $Context
        if ($readback.native -cne $Preview.candidate) { throw 'INSTALLED_COMMAND_MISMATCH' }
        $receipt.result='installed'; $receipt.next='verify-features'; Write-CopyQSetupReceipt $receipt $receiptPath
        return [pscustomobject]@{result='installed';receipt=$receiptPath;selected=$Preview.selected}
    } catch {
        $receipt.result='failed'
        $reason=$_.Exception.Message
        $receipt.reason=if ($reason -match '^[A-Z_]+$') {$reason} else {'INSTALL_FAILED'}
        try {
            $now=Get-CopyQSetupSnapshot $Context
            if ($now.native -ceq $Preview.before) { $receipt.rollback='not-required'; $receipt.next='preview' }
            elseif ($now.native -ceq $Preview.candidate) {
                $restored=Invoke-CopyQSetupBridge $Context @{action='apply';expected=$Preview.candidate;candidate=$Preview.before}
                if ($restored.native -cne $Preview.before) { throw 'RESTORE_VERIFY_FAILED' }
                $receipt.rollback='restored'; $receipt.next='preview'
            } else { $receipt.rollback='refused-drift'; $receipt.next='inspect-commands' }
        } catch { $receipt.rollback='unverified'; $receipt.next='verify-or-restore' }
        Write-CopyQSetupReceipt $receipt $receiptPath
        throw ($receipt.reason + '; rollback: ' + $receipt.rollback + '; recovery receipt: ' + $receiptPath)
    }
}

function Restore-CopyQSetupCommands($Context, [string] $ReceiptPath) {
    $path=[IO.Path]::GetFullPath($ReceiptPath)
    $receipt=Get-Content -LiteralPath $path -Raw | ConvertFrom-Json -AsHashtable
    if ($receipt.schema -ne 1 -or $receipt.session -ne $Context.Session) { throw 'RESTORE_RECEIPT_INVALID' }
    $before=[IO.File]::ReadAllText((Join-Path (Split-Path -Parent $path) 'before.ini'))
    $candidate=[IO.File]::ReadAllText((Join-Path (Split-Path -Parent $path) 'candidate.ini'))
    if ((Get-CopyQTextDigest $before) -ne $receipt.beforeDigest -or (Get-CopyQTextDigest $candidate) -ne $receipt.candidateDigest) { throw 'RESTORE_BACKUP_CHANGED' }
    $current=Get-CopyQSetupSnapshot $Context
    if ($current.native -cne $before) {
        if ($current.native -cne $candidate) { throw 'RESTORE_STATE_CHANGED' }
        $after=Invoke-CopyQSetupBridge $Context @{action='apply';expected=$candidate;candidate=$before}
        if ($after.native -cne $before) { throw 'RESTORE_VERIFY_FAILED' }
    }
    $receipt.result='restored';$receipt.rollback='restored';$receipt.next='preview'
    Write-CopyQSetupReceipt $receipt $path
    [pscustomobject]@{result='restored';receipt=$path}
}

# The newest installation that can still be undone: CopyQ has exactly the
# commands it left behind.
function Get-CopyQSetupRestorePoint($Context) {
    if (-not (Test-Path -LiteralPath $Context.StateRoot -PathType Container)) { return $null }
    $current=Get-CopyQTextDigest (Get-CopyQSetupSnapshot $Context).native
    $points=foreach ($file in Get-ChildItem -LiteralPath $Context.StateRoot -Directory -Filter 'attempt-*' | ForEach-Object { Join-Path $_.FullName 'receipt.json' }) {
        try { $receipt=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json -AsHashtable } catch { continue }
        if ($receipt.schema -eq 1 -and $receipt.session -eq $Context.Session -and $receipt.result -ne 'restored' -and $receipt.candidateDigest -eq $current) {
            [pscustomobject]@{receipt=$file;timestamp=([datetime]$receipt.timestamp).ToLocalTime();count=@($receipt.selected).Count}
        }
    }
    $points | Sort-Object timestamp | Select-Object -Last 1
}

function Test-CopyQSetupInstallation($Context, $Profile) {
    $preview=Get-CopyQSetupPreview $Context $Profile
    $matching=$preview.before -ceq $preview.candidate
    if (-not $matching) {
        return [pscustomobject]@{definitionsVerified=$false;helperChecks=@();helpersPassed=$false;
            missingDependencies=@();dependencyChecksRun=$false;reason='COMMAND_DEFINITIONS_DIFFER';
            externalServicesTested=$false;clipboardPasteTested=$false}
    }
    $checks=@(Invoke-CopyQSetupBridge $Context @{action='helpers';ids=$preview.selected;expected=$preview.candidate})
    $dependencyStatus=Get-CopyQSetupDependencyStatus $Context $preview.selected
    [pscustomobject]@{definitionsVerified=$matching;helperChecks=$checks;helpersPassed=(@($checks | Where-Object {-not $_.passed}).Count -eq 0);
        missingDependencies=@($dependencyStatus.missingDependencies);dependencyChecksRun=$true; externalServicesTested=$false; clipboardPasteTested=$false }
}

function Get-CopyQSetupDependencyStatus($Context, [string[]] $Ids, [string] $LocalAppData=$env:LOCALAPPDATA) {
    $dependencies=& (Join-Path $Context.Package.Root 'scripts/Test-Dependencies.ps1') -LocalAppData $LocalAppData -AsJson | ConvertFrom-Json
    $needs=@{}
    foreach ($id in $Ids) {
        $tool=switch ($id) {
            'canonical.markdown-render' { if (-not $dependencies.Marked.Available) {'marked (needs Node.js)'} }
            'canonical.pygments-highlight' { if (-not $dependencies.Pygments.Available) {'Python with Pygments'} }
            'canonical.ocr' { if (-not ($dependencies.Tesseract.Available -and $dependencies.TesseractLanguages.English -and $dependencies.TesseractLanguages.Hebrew)) {'Tesseract with English and Hebrew'} }
            {$_ -like 'moonlander.*'} { if (-not $dependencies.Moonlander.Available) {'Moonlander Custom Config'} }
        }
        if ($tool) {$needs[$id]=$tool}
    }
    [pscustomobject]@{ready=($needs.Count -eq 0);missingDependencies=@($needs.Values | Sort-Object -Unique);needs=$needs}
}

# Used by the build. A command keeps its date until its exported file changes.
function Update-CopyQSetupUpdateList([string] $Root, [datetime] $Now = [datetime]::UtcNow) {
    $package=Get-CopyQSetupPackage $Root
    $stamp=$Now.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'")
    $keep={param($Old,[string] $Digest) if ($Old -and $Old.digest -ceq $Digest) { ([datetime]$Old.updated).ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'") } else { $stamp }}
    $commands=[ordered]@{}
    foreach ($entry in $package.Catalog) {
        $digest=$package.CommandDigests[$entry.id]
        $commands[$entry.id]=[ordered]@{name=$entry.name;updated=(& $keep $package.Updates.commands[$entry.id] $digest);digest=$digest}
    }
    $list=[ordered]@{schema=1;updated=(& $keep $package.Updates $package.Digest);digest=$package.Digest;commands=$commands}
    [IO.File]::WriteAllText((Join-Path $package.Root $script:UpdateList),(($list | ConvertTo-Json -Depth 5) -replace "`r`n","`n")+"`n",[Text.UTF8Encoding]::new($false))
}

# Asks GitHub which version it has. Sends nothing about this PC or CopyQ.
function Get-CopyQSetupUpdate($Package, [scriptblock] $WhileWaiting = {}) {
    $url=($Package.Repository -replace '^https://github\.com/','https://raw.githubusercontent.com/') + '/main/' + $script:UpdateList
    $client=[Net.Http.HttpClient]::new(); $client.Timeout=[TimeSpan]::FromSeconds(20); $client.MaxResponseContentBufferSize=1MB
    try {
        $request=$client.GetAsync($url)
        while (-not $request.IsCompleted) { & $WhileWaiting; Start-Sleep -Milliseconds 20 }
        if ($request.IsFaulted -or $request.IsCanceled) { throw 'UPDATE_CHECK_OFFLINE' }
        if ($request.Result.StatusCode -eq 'NotFound') { throw 'UPDATE_LIST_MISSING' }
        if (-not $request.Result.IsSuccessStatusCode) { throw 'UPDATE_CHECK_OFFLINE' }
        $text=$request.Result.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    } finally { $client.Dispose() }
    Compare-CopyQSetupUpdate $Package $text
}

function Compare-CopyQSetupUpdate($Package, [string] $RemoteList) {
    try {
        $remote=$RemoteList | ConvertFrom-Json -AsHashtable
        $newer=$remote.schema -eq 1 -and $remote.digest -ne $Package.Digest -and [datetime]$remote.updated -gt [datetime]$Package.Updated
        $changed=@($remote.commands.Keys | Where-Object { $remote.commands[$_].digest -ne $Package.CommandDigests[$_] } | ForEach-Object { [string]$remote.commands[$_].name })
    } catch { throw 'UPDATE_LIST_INVALID' }
    [pscustomobject]@{ available=$newer; updated=[datetime]$remote.updated; changed=@($changed | Where-Object { $newer }) }
}

# A Git copy can be brought up to date in place, from where the check looked,
# which is not always where the copy came from. Fast-forward only: Git refuses,
# and changes nothing, if that would overwrite or have to merge local changes.
function Update-CopyQSetupPackage($Package, [scriptblock] $WhileWaiting = {}) {
    if (-not (Test-Path -LiteralPath (Join-Path $Package.Root '.git'))) { throw 'UPDATE_NOT_A_GIT_COPY' }
    $git=Get-Command git.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $git) { throw 'UPDATE_GIT_MISSING' }
    $run={param([string[]] $Arguments)
        $start=[Diagnostics.ProcessStartInfo]::new($git.Source)
        foreach ($argument in @('-C',$Package.Root)+$Arguments) { $start.ArgumentList.Add($argument) }
        $start.UseShellExecute=$false; $start.CreateNoWindow=$true; $start.RedirectStandardInput=$true; $start.RedirectStandardOutput=$true; $start.RedirectStandardError=$true
        # Fail instead of waiting for a password nobody can see being asked for.
        $start.Environment['GIT_TERMINAL_PROMPT']='0'; $start.Environment['GCM_INTERACTIVE']='never'
        $process=[Diagnostics.Process]::Start($start)
        try {
            $process.StandardInput.Close()
            $out=$process.StandardOutput.ReadToEndAsync(); $err=$process.StandardError.ReadToEndAsync()
            $clock=[Diagnostics.Stopwatch]::StartNew()
            while (-not $process.HasExited) {
                if ($clock.Elapsed.TotalSeconds -gt 120) { $process.Kill($true); throw 'UPDATE_PULL_FAILED: Git did not finish within two minutes.' }
                & $WhileWaiting; Start-Sleep -Milliseconds 20
            }
            [pscustomobject]@{ code=$process.ExitCode; out=$out.GetAwaiter().GetResult().Trim(); err=$err.GetAwaiter().GetResult().Trim() }
        } finally { $process.Dispose() }
    }.GetNewClosure()
    $branch=& $run @('symbolic-ref','--quiet','--short','HEAD')
    if ($branch.out -cne 'main') { throw 'UPDATE_PULL_FAILED: This copy is not on the branch "main".' }
    $pull=& $run @('pull','--ff-only','--no-rebase',$Package.Repository,'main')
    if ($pull.code -ne 0) { throw ('UPDATE_PULL_FAILED: ' + $pull.err) }
}

function Export-CopyQSetupProfile($Context) {
    $current=Get-CopyQSetupSnapshot $Context
    $known=@($Context.Package.Catalog.id)
    $chosen=@($current.inventory | Where-Object {$_.id -in $known})
    if (-not $chosen.Count) { throw 'NO_SUITE_COMMANDS_INSTALLED' }
    $profile=New-CopyQSetupProfile -Commands @($chosen.id) -PackageDigest $Context.Package.Digest
    foreach ($c in $chosen) { $profile.shortcuts[$c.id]=@{local=@($c.local);global=@($c.global)} }
    return $profile
}

Export-ModuleMember -Function *-CopyQ*
