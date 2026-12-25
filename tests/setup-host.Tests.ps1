$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot '..\modules\CopyQ.Setup.psm1') -Force
Import-Module (Join-Path $PSScriptRoot '..\modules\CopyQ.Isolated.psm1') -Force

Describe 'Setup profiles and package boundary' {
    It 'says which command needs which tool' {
        $context=New-CopyQSetupContext -Root (Split-Path -Parent $PSScriptRoot) -StateRoot (Join-Path $TestDrive 'state')
        $result=Get-CopyQSetupDependencyStatus $context @('moonlander.cycle-case','moonlander.smart-title','canonical.smart-title') -LocalAppData $TestDrive
        $result.ready | Should Be $false
        $result.missingDependencies | Should Be @('Moonlander Custom Config')
        (@($result.needs.Keys) | Sort-Object) -join ' ' | Should Be 'moonlander.cycle-case moonlander.smart-title'
        (Get-CopyQSetupDependencyStatus $context @('canonical.smart-title') -LocalAppData $TestDrive).ready | Should Be $true
    }
    It 'reads a file of choices saved by an older version' {
        $path=Join-Path $TestDrive 'old.json'
        [IO.File]::WriteAllText($path,'{"schema":1,"commands":["canonical.translate-en","canonical.smart-title"],"shortcuts":{},"packageDigest":"","azureRegion":"somewhere"}')
        $profile=Read-CopyQSetupProfile $path
        $profile.Contains('azureRegion') | Should Be $false
        $split=Split-CopyQSetupRetired (Get-CopyQSetupPackage (Split-Path -Parent $PSScriptRoot)) $profile.commands
        $split.commands | Should Be @('canonical.smart-title')
        $split.retired | Should Be @('canonical.translate-en')
    }
    It 'round trips only nonsecret profile choices and rejects unknown fields' {
        $path = Join-Path $TestDrive 'profile.json'
        $profile = New-CopyQSetupProfile -Commands @('canonical.dispatcher')
        Save-CopyQSetupProfile -Profile $profile -Path $path
        (Read-CopyQSetupProfile -Path $path).commands | Should Be @('canonical.dispatcher')
        $profile['key'] = 'synthetic-not-a-real-key'
        { Save-CopyQSetupProfile -Profile $profile -Path $path } | Should Throw 'PROFILE_UNKNOWN_FIELD'
    }
    It 'accepts the shortcut names CopyQ stores and names the one it refuses' {
        $path=Join-Path $TestDrive 'shortcuts.json'
        $profile=New-CopyQSetupProfile -Commands @('canonical.smart-title')
        $stored=@('del','ins','esc','pgup','pgdown','return','backspace','print','ctrl+/','ctrl+;','ctrl+,','ctrl++','num+1','ctrl+num+enter','shift+backtab','Ctrl+Shift+T','Meta+F13')
        $profile.shortcuts['canonical.smart-title']=@{local=$stored;global=@()}
        Save-CopyQSetupProfile $profile $path
        (Read-CopyQSetupProfile $path).shortcuts['canonical.smart-title'].local -join ' ' | Should Be ($stored -join ' ')
        foreach($bad in @('Ctrl+Fooo','Ctrl+','F36','')){
            $profile.shortcuts['canonical.smart-title']=@{local=@($bad);global=@()}
            Save-CopyQSetupProfile $profile $path
            {Read-CopyQSetupProfile $path} | Should Throw "PROFILE_SHORTCUT_INVALID: $bad"
        }
    }
    It 'finds a per-user CopyQ installation and says when there is none' {
        $saved=@($env:PATH,$env:ProgramFiles,$env:LOCALAPPDATA)
        try{
            $env:PATH='';$env:ProgramFiles=Join-Path $TestDrive 'pf';$env:LOCALAPPDATA=Join-Path $TestDrive 'local'
            $root=Split-Path -Parent $PSScriptRoot
            {New-CopyQSetupContext -Root $root} | Should Throw 'COPYQ_NOT_INSTALLED'
            $exe=Join-Path $env:LOCALAPPDATA 'Programs\CopyQ\copyq.exe'
            [void](New-Item -ItemType File -Force $exe)
            (New-CopyQSetupContext -Root $root).Executable | Should Be ([IO.Path]::GetFullPath($exe))
        }finally{$env:PATH,$env:ProgramFiles,$env:LOCALAPPDATA=$saved}
    }
    It 'starts CopyQ and waits until it answers' {
        $saved=@($env:COPYQ_SETTINGS_PATH,$env:COPYQ_ITEM_DATA_PATH)
        $env:COPYQ_SETTINGS_PATH=Join-Path $TestDrive 'start-settings';$env:COPYQ_ITEM_DATA_PATH=Join-Path $TestDrive 'start-items'
        $context=New-CopyQSetupContext -Root (Split-Path -Parent $PSScriptRoot) -Session ('cqst-'+[guid]::NewGuid().ToString('N').Substring(0,8)) -StateRoot (Join-Path $TestDrive 'state')
        # On the invisible desktop, so that no window opens in front of anybody.
        Mock Open-CopyQSetupServer -ModuleName CopyQ.Setup {$global:setupStarted=Start-IsolatedCopyQServer -Executable $Context.Executable -Session $Context.Session}
        try{
            {Get-CopyQSetupSnapshot $context} | Should Throw 'COPYQ_REQUEST_FAILED'
            Start-CopyQSetupServer $context
            (Get-CopyQSetupSnapshot $context).native | Should Match 'Command'
            Mock Open-CopyQSetupServer -ModuleName CopyQ.Setup {}
            $context.Session+='-none'
            {Start-CopyQSetupServer $context -TimeoutSeconds 1} | Should Throw 'COPYQ_START_FAILED'
        }finally{
            if($global:setupStarted){$context.Session=$context.Session -replace '-none$';Invoke-CopyQSetupProcess $context @('exit') | Out-Null;[void]$setupStarted.WaitForExit(5000)}
            Remove-Variable setupStarted -Scope Global -ErrorAction SilentlyContinue
            $env:COPYQ_SETTINGS_PATH,$env:COPYQ_ITEM_DATA_PATH=$saved
        }
    }
    It 'reports a CopyQ that is not running by its exit code, not by the broken input pipe' {
        $context=New-CopyQSetupContext -Root (Split-Path -Parent $PSScriptRoot) -Session ('cqst-'+[guid]::NewGuid().ToString('N').Substring(0,8)) -StateRoot (Join-Path $TestDrive 'state')
        {Get-CopyQSetupSnapshot $context} | Should Throw 'COPYQ_REQUEST_FAILED'
    }
    It 'rejects traversal and rooted package filenames' {
        { Resolve-CopyQPackagePath -Root $TestDrive -Relative '../escape.ini' } | Should Throw 'PACKAGE_PATH_INVALID'
        { Resolve-CopyQPackagePath -Root $TestDrive -Relative 'C:/escape.ini' } | Should Throw 'PACKAGE_PATH_INVALID'
    }
    It 'reads all eighteen available command exports without requiring Node' {
        $package = Get-CopyQSetupPackage -Root (Split-Path -Parent $PSScriptRoot)
        $package.Catalog.Count | Should Be 18
        $package.Digest | Should Match '^[a-f0-9]{64}$'
        ($package.Catalog | Where-Object id -eq 'canonical.secret-protection').ini | Should Match 'InternalId=canonical.secret-protection'
    }
}

Describe 'Setup native installation and command-only recovery' {
    BeforeAll {
        $script:setupRoot = Split-Path -Parent $PSScriptRoot
        $script:setupSession = 'cqst-' + [guid]::NewGuid().ToString('N').Substring(0,8)
        $script:oldSettings = $env:COPYQ_SETTINGS_PATH; $script:oldItems = $env:COPYQ_ITEM_DATA_PATH
        $env:COPYQ_SETTINGS_PATH = Join-Path $TestDrive 'settings'; $env:COPYQ_ITEM_DATA_PATH = Join-Path $TestDrive 'items'
        $script:setupContext = New-CopyQSetupContext -Root $setupRoot -Session $setupSession -StateRoot (Join-Path $TestDrive 'state')
        $script:setupServer = Start-IsolatedCopyQServer -Executable $setupContext.Executable -Session $setupSession
        for ($attempt=0; $attempt -lt 40; $attempt++) {
            Start-Sleep -Milliseconds 100
            try { Invoke-CopyQSetupProcess $setupContext @('tab') | Out-Null; break } catch { if ($attempt -eq 39) { throw } }
        }
        Invoke-CopyQSetupProcess $setupContext @('eval',"setCommands([{name:'Unrelated',cmd:'copyq: 1',re:/^keep$/}]);tab('Existing');insert(0,'keep item');'READY'") | Out-Null
    }
    AfterAll {
        if ($script:setupContext) { Invoke-CopyQSetupProcess $setupContext @('exit') | Out-Null }
        if ($script:setupServer) { [void]$setupServer.WaitForExit(5000) }
        $env:COPYQ_SETTINGS_PATH=$script:oldSettings; $env:COPYQ_ITEM_DATA_PATH=$script:oldItems
    }
    It 'discovers legacy Moonlander read-only, updates one without duplicates and restores its native definition' {
        $original=Get-CopyQSetupSnapshot $setupContext
        try {
            $fixture=@'
var cs=commands();
[['Smart Title Case','smartTitleCase','F13','{}'],['Cycle Case','cycleCase','F19','{reselect: true}'],['Transplant Hebrew-English','transplantHebrewEnglish','F22','{}']].forEach(function(x){
 cs.push({name:'Moonlander: '+x[0],globalShortcuts:[x[2]],isGlobalShortcut:true,cmd:"copyq:\nsource('D:/Tools/MoonlanderTextTools/transformations.js');\nsource('D:/Tools/MoonlanderTextTools/transaction.js');\nMoonlanderTransaction.runTransaction(MoonlanderTransforms."+x[1]+", "+x[3]+", MoonlanderTransaction.createCopyQAdapter('D:/Tools/MoonlanderTextTools/Moonlander.Reselect.exe'));"});
});setCommands(cs);
'@
            Invoke-CopyQSetupProcess $setupContext @('eval','-') $fixture | Out-Null
            $before=Get-CopyQSetupSnapshot $setupContext
            $profile=Export-CopyQSetupProfile $setupContext
            ($profile.commands -join ';') | Should Be 'moonlander.smart-title;moonlander.cycle-case;moonlander.hebrew-layout'
            $profile.shortcuts['moonlander.smart-title'].global | Should Be @('F13')
            ((Get-CopyQSetupSnapshot $setupContext).native -ceq $before.native) | Should Be $true
            Invoke-CopyQSetupProcess $setupContext @('eval',"String(commands().filter(function(c){return /^Moonlander:/.test(c.name)&&!!c.internalId;}).length)") | Should Be '0'
            $single=New-CopyQSetupProfile -Commands @('moonlander.smart-title')
            $preview=Get-CopyQSetupPreview $setupContext $single
            $preview.added.Count | Should Be 0
            $preview.updated | Should Be @('moonlander.smart-title')
            $preview.preserved | Should Be ($before.inventory.Count-1)
            $after=Invoke-CopyQSetupBridge $setupContext @{action='apply';expected=$preview.before;candidate=$preview.candidate}
            $after.inventory.Count | Should Be $before.inventory.Count
            @($after.inventory | Where-Object id -eq 'moonlander.smart-title').Count | Should Be 1
            Invoke-CopyQSetupProcess $setupContext @('eval',"String(commands().filter(function(c){return /^Moonlander:/.test(c.name)&&!c.internalId;}).length)") | Should Be '2'
            (Get-CopyQSetupPreview $setupContext $single).unchanged | Should Be @('moonlander.smart-title')
            $restored=Invoke-CopyQSetupBridge $setupContext @{action='apply';expected=$after.native;candidate=$before.native}
            ($restored.native -ceq $before.native) | Should Be $true
        } finally {
            $now=Get-CopyQSetupSnapshot $setupContext
            Invoke-CopyQSetupBridge $setupContext @{action='apply';expected=$now.native;candidate=$original.native} | Out-Null
        }
    }
    It 'installs selection, reads it back, repeats safely and restores exact native commands' {
        $profile = New-CopyQSetupProfile -Commands @('canonical.dispatcher','canonical.undo-delete')
        $before = Get-CopyQSetupSnapshot $setupContext
        $preview = Get-CopyQSetupPreview $setupContext $profile
        $preview.added.Count | Should Be 3
        $installed = Install-CopyQSetupSelection $setupContext $preview
        $installed.result | Should Be 'installed'
        $after = Get-CopyQSetupSnapshot $setupContext
        $after.inventory.Count | Should Be ($before.inventory.Count + 3)
        $verification=Test-CopyQSetupInstallation $setupContext $profile
        $verification.definitionsVerified | Should Be $true
        $verification.helpersPassed | Should Be $true
        $verification.helperChecks.Count | Should Be 1
        (Export-CopyQSetupProfile $setupContext).commands.Count | Should Be 3
        $repeat = Get-CopyQSetupPreview $setupContext $profile
        (Install-CopyQSetupSelection $setupContext $repeat).result | Should Be 'unchanged'
        (Restore-CopyQSetupCommands $setupContext $installed.receipt).result | Should Be 'restored'
        (Get-CopyQSetupSnapshot $setupContext).native | Should Be $before.native
        Invoke-CopyQSetupProcess $setupContext @('eval',"tab('Existing');str(read(0))") | Should Be 'keep item'
    }
    It 'installs every general tool, removes a retired command only when asked, and undoes both' {
        $original=Get-CopyQSetupSnapshot $setupContext
        try {
            Invoke-CopyQSetupProcess $setupContext @('eval',"var c=commands();c.push({internalId:'canonical.translate-en',name:'Translate to English',cmd:'copyq: // Old',re:/^UNCHANGED$/});c.push({name:'Moonlander: Smart Title Case',cmd:'copyq: // Existing companion',globalShortcuts:['F13'],isGlobalShortcut:true});setCommands(c)") | Out-Null
            $baseline=Get-CopyQSetupSnapshot $setupContext
            $others="str(exportCommands(commands().filter(function(c){return c.internalId==='canonical.translate-en'||!/^canonical\./.test(c.internalId||'');})))"
            $othersBefore=Invoke-CopyQSetupProcess $setupContext @('eval',$others)
            $ids=@($setupContext.Package.Catalog.id | Where-Object {$_ -like 'canonical.*' -and $_ -ne 'canonical.secret-protection'})
            $ids.Count | Should Be 14
            $profile=New-CopyQSetupProfile -Commands $ids
            $preview=Get-CopyQSetupPreview $setupContext $profile
            $preview.missingDependencies.Count | Should Be 0
            $preview.preserved | Should Be $baseline.inventory.Count
            $first=Install-CopyQSetupSelection $setupContext $preview
            $verified=Test-CopyQSetupInstallation $setupContext $profile
            $verified.definitionsVerified | Should Be $true
            $verified.helpersPassed | Should Be $true
            ((Invoke-CopyQSetupProcess $setupContext @('eval',$others)) -ceq $othersBefore) | Should Be $true
            $state=Get-CopyQSetupStatus $setupContext
            @($state.status.PSObject.Properties | Where-Object Value -ne 'current').Count | Should Be 0
            @($state.status.PSObject.Properties).Count | Should Be 14
            $between=(Get-CopyQSetupSnapshot $setupContext).native

            $removal=New-CopyQSetupProfile -Commands @('canonical.translate-en')
            $preview=Get-CopyQSetupPreview $setupContext $removal
            $preview.removed | Should Be @('canonical.translate-en')
            $preview.updated.Count | Should Be 0
            Start-Sleep -Milliseconds 20
            $second=Install-CopyQSetupSelection $setupContext $preview
            $after=Get-CopyQSetupSnapshot $setupContext
            @($after.inventory | Where-Object id -eq 'canonical.translate-en').Count | Should Be 0
            $after.inventory.Count | Should Be ($baseline.inventory.Count+13)
            (Test-CopyQSetupInstallation $setupContext $removal).definitionsVerified | Should Be $true

            # Undo goes back one installation at a time, newest first.
            $point=Get-CopyQSetupRestorePoint $setupContext
            $point.receipt | Should Be $second.receipt
            Restore-CopyQSetupCommands $setupContext $point.receipt | Out-Null
            ((Get-CopyQSetupSnapshot $setupContext).native -ceq $between) | Should Be $true
            $point=Get-CopyQSetupRestorePoint $setupContext
            $point.receipt | Should Be $first.receipt
            Restore-CopyQSetupCommands $setupContext $point.receipt | Out-Null
            ((Get-CopyQSetupSnapshot $setupContext).native -ceq $baseline.native) | Should Be $true
            Get-CopyQSetupRestorePoint $setupContext | Should Be $null
        } finally {
            $encoded=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($original.native))
            Invoke-CopyQSetupProcess $setupContext @('eval',"setCommands(importCommands(str(fromBase64('$encoded'))))") | Out-Null
        }
    }
    It 'refuses installation before mutation when a selected dependency is missing' {
        $previousLocal=$env:LOCALAPPDATA
        try {
            $env:LOCALAPPDATA=Join-Path $TestDrive 'not-configured'
            $profile=New-CopyQSetupProfile -Commands @('moonlander.smart-title')
            $preview=Get-CopyQSetupPreview $setupContext $profile
            $preview.missingDependencies.Count | Should BeGreaterThan 0
            $before=Get-CopyQSetupSnapshot $setupContext
            {Install-CopyQSetupSelection $setupContext $preview} | Should Throw 'DEPENDENCIES_MISSING'
            ((Get-CopyQSetupSnapshot $setupContext).native -ceq $before.native) | Should Be $true
        } finally {$env:LOCALAPPDATA=$previousLocal}
    }
    It 'recovers an interrupted prepared receipt and detects modified backup bytes' {
        $profile=New-CopyQSetupProfile -Commands @('canonical.html-sanitizer')
        $before=Get-CopyQSetupSnapshot $setupContext
        $installed=Install-CopyQSetupSelection $setupContext (Get-CopyQSetupPreview $setupContext $profile)
        $receipt=Get-Content $installed.receipt -Raw | ConvertFrom-Json -AsHashtable
        $receipt.result='prepared'
        Write-CopyQSetupReceipt $receipt $installed.receipt
        (Restore-CopyQSetupCommands $setupContext $installed.receipt).result | Should Be 'restored'
        (Get-CopyQSetupSnapshot $setupContext).native | Should Be $before.native
        $backup=Join-Path (Split-Path -Parent $installed.receipt) 'before.ini'
        [IO.File]::AppendAllText($backup,'changed')
        {Restore-CopyQSetupCommands $setupContext $installed.receipt} | Should Throw 'RESTORE_BACKUP_CHANGED'
    }
    It 'preserves intentional carriage returns and native regular expressions in unrelated commands' {
        $original=Invoke-CopyQSetupProcess $setupContext @('eval','var c=commands();c.push({name:"CR fixture",cmd:"copyq: // first\rsecond",re:/^CaseSensitive$/});setCommands(c);JSON.stringify(commands().filter(function(x){return x.name==="CR fixture";})[0].cmd)')
        $profile=New-CopyQSetupProfile -Commands @('canonical.html-sanitizer')
        $installed=Install-CopyQSetupSelection $setupContext (Get-CopyQSetupPreview $setupContext $profile)
        $actual=Invoke-CopyQSetupProcess $setupContext @('eval','JSON.stringify(commands().filter(function(x){return x.name==="CR fixture";})[0].cmd)')
        ($actual -ceq $original) | Should Be $true
        Invoke-CopyQSetupProcess $setupContext @('eval','var c=commands().filter(function(x){return x.name==="CR fixture";})[0];c.re.test("CaseSensitive") && !c.re.test("casesensitive")') | Should Be 'true'
        (Restore-CopyQSetupCommands $setupContext $installed.receipt).result | Should Be 'restored'
    }
    It 'sees no update in a command that only has the line endings of a Windows Git copy inside it' {
        $original=Get-CopyQSetupSnapshot $setupContext
        try{
            $entry=$setupContext.Package.Catalog | Where-Object id -eq 'canonical.undo-delete'
            $encoded=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($entry.ini -replace "`n","`r`n")))
            Invoke-CopyQSetupProcess $setupContext @('eval',"var c=importCommands(str(fromBase64('$encoded')));setCommands(c.concat(commands()));/\r/.test(c[0].cmd)") | Should Be 'true'
            (Get-CopyQSetupStatus $setupContext).status.'canonical.undo-delete' | Should Be 'current'
            (Get-CopyQSetupPreview $setupContext (New-CopyQSetupProfile -Commands @('canonical.undo-delete'))).unchanged | Should Be @('canonical.undo-delete')
            Invoke-CopyQSetupProcess $setupContext @('eval',"var c=commands();c[0].cmd+=' ';setCommands(c)") | Out-Null
            (Get-CopyQSetupStatus $setupContext).status.'canonical.undo-delete' | Should Be 'update'
        }finally{
            $encoded=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($original.native))
            Invoke-CopyQSetupProcess $setupContext @('eval',"setCommands(importCommands(str(fromBase64('$encoded'))))") | Out-Null
        }
    }
    It 'keeps commands whose script starts with an empty line exactly, through install and restore' {
        $original=Get-CopyQSetupSnapshot $setupContext
        $read="JSON.stringify(commands().filter(function(c){return /^Blank/.test(c.name);}))"
        try{
            $fixture='var c=commands();["\ncopyq: 1","\n\ncopyq:\n    if (1) {\n\n        2\n    }\n","\n    copyq: 3","\n"].forEach(function(x,i){c.push({name:"Blank "+i,cmd:x,matchCmd:x,shortcuts:["ctrl+,"],re:/^K$/});});setCommands(c);'
            $before=Invoke-CopyQSetupProcess $setupContext @('eval','-') ($fixture+$read)
            $baseline=Get-CopyQSetupSnapshot $setupContext
            $profile=New-CopyQSetupProfile -Commands @('canonical.copy-json')
            $installed=Install-CopyQSetupSelection $setupContext (Get-CopyQSetupPreview $setupContext $profile)
            $installed.result | Should Be 'installed'
            ((Invoke-CopyQSetupProcess $setupContext @('eval',$read)) -ceq $before) | Should Be $true
            (Restore-CopyQSetupCommands $setupContext $installed.receipt).result | Should Be 'restored'
            ((Invoke-CopyQSetupProcess $setupContext @('eval',$read)) -ceq $before) | Should Be $true
            ((Get-CopyQSetupSnapshot $setupContext).native -ceq $baseline.native) | Should Be $true
        }finally{
            $encoded=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($original.native))
            Invoke-CopyQSetupProcess $setupContext @('eval',"setCommands(importCommands(str(fromBase64('$encoded'))))") | Out-Null
        }
    }
    It 'refuses before changing anything when the commands cannot be reloaded exactly' {
        $before=Get-CopyQSetupSnapshot $setupContext
        {Invoke-CopyQSetupBridge $setupContext @{action='apply';expected=$before.native;candidate=$before.native+"`nUnknownField=lost"}} | Should Throw 'COMMAND_ROUNDTRIP_UNSTABLE'
        ((Get-CopyQSetupSnapshot $setupContext).native -ceq $before.native) | Should Be $true
    }
    It 'updates a command that is switched off without switching it on, and names a shortcut conflict' {
        $original=Get-CopyQSetupSnapshot $setupContext
        try{
            $ini=($setupContext.Package.Catalog | Where-Object id -eq 'canonical.ocr').ini
            $encoded=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($ini))
            Invoke-CopyQSetupProcess $setupContext @('eval',"var n=importCommands(str(fromBase64('$encoded')))[0];n.cmd='copyq: old';n.enable=false;n.isGlobalShortcut=false;n.shortcuts=['ctrl+k'];setCommands(commands().concat([n]))") | Out-Null
            Mock Get-CopyQSetupDependencyStatus -ModuleName CopyQ.Setup {return [pscustomobject]@{ready=$true;missingDependencies=@()}}
            $profile=Export-CopyQSetupProfile $setupContext
            $profile.commands=@('canonical.ocr');$profile.shortcuts=@{'canonical.ocr'=$profile.shortcuts['canonical.ocr']}
            $preview=Get-CopyQSetupPreview $setupContext $profile
            (Install-CopyQSetupSelection $setupContext $preview).result | Should Be 'installed'
            Invoke-CopyQSetupProcess $setupContext @('eval',"var o=commands().filter(function(c){return c.internalId==='canonical.ocr';})[0];[o.enable,o.isGlobalShortcut,o.cmd==='copyq: old',o.shortcuts.join(),o.globalShortcuts.join()].join('|')") | Should Be 'false|false|false|ctrl+k|meta+ctrl+t'
            $preview.keptDisabled | Should Be @('canonical.ocr')
            $preview.keptGlobalOff | Should Be @('canonical.ocr')
            Invoke-CopyQSetupProcess $setupContext @('eval',"setCommands(commands().concat([{name:'Mine',cmd:'copyq: 1',shortcuts:['ctrl+z']}]))") | Out-Null
            {Get-CopyQSetupPreview $setupContext (New-CopyQSetupProfile -Commands @('canonical.undo-delete'))} | Should Throw 'SHORTCUT_CONFLICT: ctrl+z is used by "Mine" and "Undo Delete"'
        }finally{
            $encoded=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($original.native))
            Invoke-CopyQSetupProcess $setupContext @('eval',"setCommands(importCommands(str(fromBase64('$encoded'))))") | Out-Null
        }
    }
    It 'rejects preview drift and refuses rollback over later command edits' {
        $profile = New-CopyQSetupProfile -Commands @('canonical.smart-title')
        $preview = Get-CopyQSetupPreview $setupContext $profile
        Invoke-CopyQSetupProcess $setupContext @('eval',"var c=commands();c.push({name:'Later edit',cmd:'copyq: 2'});setCommands(c)") | Out-Null
        { Install-CopyQSetupSelection $setupContext $preview } | Should Throw 'COMMAND_STATE_CHANGED'
        $installed = Install-CopyQSetupSelection $setupContext (Get-CopyQSetupPreview $setupContext $profile)
        Invoke-CopyQSetupProcess $setupContext @('eval',"var c=commands();c.push({name:'Another edit',cmd:'copyq: 3'});setCommands(c)") | Out-Null
        { Restore-CopyQSetupCommands $setupContext $installed.receipt } | Should Throw 'RESTORE_STATE_CHANGED'
    }
    It 'restores the recorded baseline after an injected readback acceptance failure' {
        $profile=New-CopyQSetupProfile -Commands @('canonical.toggle-case')
        $preview=Get-CopyQSetupPreview $setupContext $profile
        $prior=@(Get-ChildItem $setupContext.StateRoot -Directory | ForEach-Object FullName)
        & (Get-Module CopyQ.Setup) {$script:setupReadbackCalls=0}
        Mock Get-CopyQSetupSnapshot -ModuleName CopyQ.Setup {
            $script:setupReadbackCalls++
            $snapshot=Invoke-CopyQSetupBridge $Context @{action='snapshot'}
            if ($script:setupReadbackCalls -eq 2) {$snapshot.native+='injected acceptance failure'}
            return $snapshot
        }
        {Install-CopyQSetupSelection $setupContext $preview} | Should Throw 'INSTALLED_COMMAND_MISMATCH; rollback: restored; recovery receipt: '
        $new=@(Get-ChildItem $setupContext.StateRoot -Directory | Where-Object {$_.FullName -notin $prior})
        $new.Count | Should Be 1
        $receipt=Get-Content (Join-Path $new[0].FullName 'receipt.json') -Raw | ConvertFrom-Json
        $receipt.result | Should Be 'failed'
        $receipt.rollback | Should Be 'restored'
        ((Get-CopyQSetupSnapshot $setupContext).native -ceq $preview.before) | Should Be $true
    }
    It 'does not execute helper code from an edited installed command during verification' {
        $profile=New-CopyQSetupProfile -Commands @('canonical.smart-title')
        Install-CopyQSetupSelection $setupContext (Get-CopyQSetupPreview $setupContext $profile) | Out-Null
        $probe='settings("setup_probe","");var c=commands();for(var i=0;i<c.length;i++)if(c[i].internalId==="canonical.smart-title")c[i].cmd=c[i].cmd.replace("copyq:","copyq: settings(''setup_probe'',''RAN'');");setCommands(c)'
        Invoke-CopyQSetupProcess $setupContext @('eval',$probe) | Out-Null
        $result=Test-CopyQSetupInstallation $setupContext $profile
        $result.definitionsVerified | Should Be $false
        Invoke-CopyQSetupProcess $setupContext @('eval',"str(settings('setup_probe'))") | Should Be ''
    }
    It 'detects case-only edits, installs their repair and refuses case-only rollback drift' {
        $profile=New-CopyQSetupProfile -Commands @('canonical.smart-title')
        Install-CopyQSetupSelection $setupContext (Get-CopyQSetupPreview $setupContext $profile) | Out-Null
        Invoke-CopyQSetupProcess $setupContext @('eval','var c=commands();for(var i=0;i<c.length;i++)if(c[i].internalId==="canonical.smart-title")c[i].name=c[i].name.toLowerCase();setCommands(c)') | Out-Null
        (Test-CopyQSetupInstallation $setupContext $profile).definitionsVerified | Should Be $false
        $installed=Install-CopyQSetupSelection $setupContext (Get-CopyQSetupPreview $setupContext $profile)
        $installed.result | Should Be 'installed'
        Invoke-CopyQSetupProcess $setupContext @('eval','var c=commands();for(var i=0;i<c.length;i++)if(c[i].internalId==="canonical.smart-title")c[i].name=c[i].name.toUpperCase();setCommands(c)') | Out-Null
        {Restore-CopyQSetupCommands $setupContext $installed.receipt} | Should Throw 'RESTORE_STATE_CHANGED'
    }
}
