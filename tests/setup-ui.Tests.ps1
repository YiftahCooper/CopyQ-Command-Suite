$ErrorActionPreference='Stop'
$script:root=Split-Path -Parent $PSScriptRoot
Get-Module CopyQ.SetupWindow,CopyQ.Setup -All | Remove-Module -Force
Import-Module (Join-Path $root 'modules/CopyQ.Setup.psm1')
Import-Module (Join-Path $root 'modules/CopyQ.SetupWindow.psm1')
$script:window=Get-Module CopyQ.SetupWindow

Describe 'What the Setup window says' {
    BeforeAll {
        function Get-Overview($With) {
            $values=@{Installed=5;Updates=0;Retired=@();Blocked=@();Version=[datetime]'2026-12-25T10:00:00Z';Online=$null}
            foreach($key in $With.Keys){$values[$key]=$With[$key]}
            & $window {param($values) Get-CopyQOverview @values} $values
        }
        function Get-Preview($With) {
            $values=[ordered]@{before='old';candidate='new';added=@();updated=@();unchanged=@();removed=@();replacedProtection=@();keptDisabled=@();keptGlobalOff=@();preserved=20;selected=@();needsRestart=$false;missingDependencies=@()}
            foreach($key in $With.Keys){$values[$key]=$With[$key]}
            [pscustomobject]$values
        }
        $script:names=@{'canonical.dispatcher'='Clipboard Router';'canonical.ocr'='Copy Text in Image';'canonical.gone'='Gone';'canonical.secret-protection'='Secret Protection (Standalone)';'canonical.show-frequent'='Show Frequent'}
        function Get-Plan($With,[string[]] $Asked) {& $window {param($p,$n,$a) Get-CopyQPlan $p $n $a} (Get-Preview $With) $names $Asked}
        function Get-Problem([string] $Reason) {& $window {param($r) Get-CopyQProblem $r} $Reason}
    }
    It 'leads with what there is to do' {
        (Get-Overview @{}).Title | Should Be 'Your commands are up to date'
        (Get-Overview @{Updates=1}).Title | Should Be '1 update is ready'
        $updates=Get-Overview @{Updates=3;Retired=@('Gone');Blocked=@('Copy Text in Image')}
        $updates.Title | Should Be '3 updates are ready'
        $updates.Text | Should Match 'removing Gone'
        $updates.Text | Should Match 'tool is missing: Copy Text in Image'
        (Get-Overview @{Installed=0}).Title | Should Be 'Choose the commands you want'
    }
    It 'never claims to have asked GitHub when it has not' {
        (Get-Overview @{}).Text | Should Match 'Compared with the version on this PC, from 25 Dec 2026, \d\d:\d\d\.'
        (Get-Overview @{Online='offline'}).Text | Should Match '^Setup could not check for a newer version: GitHub could not be reached'
        (Get-Overview @{Online='missing'}).Text | Should Match '^Setup could not check for a newer version'
        foreach($online in $null,'offline','missing'){(Get-Overview @{Online=$online}).Text | Should Not Match 'newest'}
        (Get-Overview @{Online='newest'}).Text | Should Match 'newest version, from 25 Dec 2026'
        $newer=Get-Overview @{Updates=2;Online=[pscustomobject]@{available=$true;updated=[datetime]'2027-01-03T10:00:00Z';changed=@('Undo Delete','To Title Case')}}
        $newer.Title | Should Be 'A newer version is on GitHub'
        $newer.Text | Should Match '3 Jan 2027, \d\d:\d\d\. Changed: Undo Delete, To Title Case\.'
    }
    It 'asks before a change with names, consequences and a button that says what it does' {
        $plan=Get-Plan @{updated=@('canonical.dispatcher');selected=@('canonical.dispatcher')} @('canonical.dispatcher')
        $plan.Title | Should Be 'Update 1 command?';$plan.Action | Should Be 'Update 1 command'
        $plan.Text | Should Match 'Update: Clipboard Router'
        $plan.Text | Should Match 'other 20 commands stay as they are'
        $plan.Text | Should Not Match 'canonical\.|start it again|Included'
        (Get-Plan @{added=@('canonical.ocr')} @('canonical.ocr')).Text | Should Not Match 'Your shortcuts are kept'
        $mixed=Get-Plan @{added=@('canonical.dispatcher');removed=@('canonical.gone');replacedProtection=@('canonical.secret-protection');selected=@('canonical.dispatcher','canonical.show-frequent');needsRestart=$true;preserved=1} @('canonical.show-frequent','canonical.gone')
        $mixed.Action | Should Be 'Make 2 changes'
        foreach($part in 'Install: Clipboard Router','no longer part of the suite: Gone','only one protection command.+Secret Protection','your choice needs it: Clipboard Router','other 1 command stays as it is','exit CopyQ and start it again'){$mixed.Text | Should Match $part}
        (Get-Plan @{candidate='old'} @()).Changes | Should Be $false
    }
    It 'says which commands stay switched off' {
        $text=(Get-Plan @{updated=@('canonical.dispatcher','canonical.ocr');keptDisabled=@('canonical.dispatcher');keptGlobalOff=@('canonical.ocr')} @()).Text
        $text | Should Match 'Stays switched off, as you left it: Clipboard Router'
        $text | Should Match 'shortcut stays switched off, as you left it: Copy Text in Image'
    }
    It 'does not claim success when a check failed' {
        foreach($failure in 'definitionsVerified','helpersPassed','dependencyChecksRun','missingDependencies'){
            $check=@{definitionsVerified=$true;helpersPassed=$true;dependencyChecksRun=$true;missingDependencies=@()}
            $check[$failure]=if($failure -eq 'missingDependencies'){@('marked')}else{$false}
            (& $window {param($c) Get-CopyQResult $c '1 command updated' $false} ([pscustomobject]$check)).Title | Should Match '^Installed, but'
        }
        $good=[pscustomobject]@{definitionsVerified=$true;helpersPassed=$true;dependencyChecksRun=$true;missingDependencies=@()}
        $result=& $window {param($c) Get-CopyQResult $c '1 command updated' $true} $good
        $result.Title | Should Be 'Done: 1 command updated'
        $result.Text | Should Match 'exit CopyQ completely and start it again'
        $result.Text | Should Match 'cannot test copying and pasting'
    }
    It 'says what state the commands are in after a failed installation: <Rollback>' -TestCases @(
        @{Rollback='restored';Expected='previous commands were put back'},@{Rollback='not-required';Expected='Nothing was changed'},
        @{Rollback='refused-drift';Expected='neither your previous commands nor the new ones'},@{Rollback='unverified';Expected='could not confirm.+Undo the last installation'}) {
        param($Rollback,$Expected)
        foreach($reason in 'INSTALLED_COMMAND_MISMATCH','COPYQ_TIMEOUT','COMMAND_STATE_CHANGED'){
            (Get-Problem "$reason; rollback: $Rollback; recovery receipt: C:\synthetic\receipt.json").Text | Should Match $Expected
        }
    }
    It 'tells problems apart and names the shortcut or tool' {
        (Get-Problem 'COPYQ_NOT_INSTALLED').Title | Should Be 'CopyQ is not installed'
        (Get-Problem 'COPYQ_REQUEST_FAILED').Title | Should Be 'CopyQ is not running'
        (Get-Problem 'COPYQ_TIMEOUT').Title | Should Be 'CopyQ is not answering'
        (Get-Problem 'COPYQ_SCRIPT_FAILED').Title | Should Be 'Setup stopped'
        (Get-Problem 'SHORTCUT_CONFLICT: ctrl+z is used by "Mine" and "Undo Delete"').Text | Should Match 'ctrl\+z is used by "Mine"'
        (Get-Problem 'PROFILE_SHORTCUT_INVALID: Ctrl+Fooo').Text | Should Match 'shortcut: Ctrl\+Fooo'
        (Get-Problem 'DEPENDENCIES_MISSING: Copy Text in Image needs Tesseract.').Text | Should Match 'Copy Text in Image needs Tesseract'
    }
}

Describe 'The Setup window' {
    BeforeEach {
        # What the fake CopyQ has, and what the window asked it to do. Global, because
        # the replacements below run inside the modules.
        $global:setupFake=@{Inventory=@();Status=@{};Needs=@{};Confirm=$true;Asked=@();Requests=@();Installs=0;Checks=0;Started=0;StartError='';BridgeError='';InstallError='';CheckError='';Check=@{definitionsVerified=$true;helpersPassed=$true;dependencyChecksRun=$true;missingDependencies=@();helperChecks=@()};Update=$null;Pulled=0;Opened=@()}
        Mock Invoke-CopyQSetupProcess -ModuleName CopyQ.Setup {'CopyQ Clipboard Manager v16.0.0'}
        Mock Get-CopyQSetupDependencyStatus -ModuleName CopyQ.Setup {[pscustomobject]@{ready=$true;missingDependencies=@($Ids | ForEach-Object {$setupFake.Needs[$_]} | Where-Object {$_});needs=$setupFake.Needs}}
        Mock Invoke-CopyQSetupBridge -ModuleName CopyQ.Setup {
            if($setupFake.BridgeError){throw $setupFake.BridgeError}
            if($Request.action -eq 'snapshot'){return [pscustomobject]@{native='old';inventory=@($setupFake.Inventory | ForEach-Object {[pscustomobject]$_});status=[pscustomobject]$setupFake.Status}}
            $setupFake.Requests+=$Request
            $changed=@($Request.ids | Where-Object {$setupFake.Status[$_] -ne 'current' -or $Request.shortcuts.Contains($_)})
            [pscustomobject]@{before='old';candidate=$(if($changed.Count -or $Request.retired.Count){'new'}else{'old'});added=@();updated=$changed;unchanged=@();removed=@($Request.retired);replacedProtection=@();keptDisabled=@();keptGlobalOff=@();preserved=20;selected=@($Request.ids);needsRestart=$false}
        }
        Mock Confirm-CopyQChange -ModuleName CopyQ.SetupWindow {$setupFake.Asked+="$Title`n$Text";$setupFake.Confirm}
        Mock Install-CopyQSetupSelection -ModuleName CopyQ.SetupWindow {$setupFake.Installs++;if($setupFake.InstallError){throw $setupFake.InstallError};[pscustomobject]@{result='installed';receipt='synthetic\receipt.json'}}
        Mock Test-CopyQSetupInstallation -ModuleName CopyQ.SetupWindow {$setupFake.Checks++;if($setupFake.CheckError){throw $setupFake.CheckError};[pscustomobject]$setupFake.Check}
        Mock Get-CopyQSetupUpdate -ModuleName CopyQ.SetupWindow {if($setupFake.Update -is [string]){throw $setupFake.Update};$setupFake.Update}
        Mock Update-CopyQSetupPackage -ModuleName CopyQ.SetupWindow {$setupFake.Pulled++}
        Mock Start-CopyQSetupServer -ModuleName CopyQ.SetupWindow {$setupFake.Started++;if($setupFake.StartError){throw $setupFake.StartError};$setupFake.BridgeError=''}
        Mock Start-Process -ModuleName CopyQ.SetupWindow {$setupFake.Opened+=$FilePath}
        $script:ui=& $window {param($root) New-CopyQSetupWindow $root} $root
        function Open-Window {& $window {Invoke-CopyQStep {Update-CopyQRows;Show-CopyQOverview}};if($ui.Title.Text -eq 'Setup stopped'){throw $ui.Details}}
        function Push($Control) {if($Control -is [Windows.Forms.ToolStripItem]){$Control.PerformClick()}else{if(-not $Control.Enabled){throw "DISABLED: $($Control.Text)"};[void]$Control.GetType().GetMethod('OnClick',[Reflection.BindingFlags]'Instance,NonPublic').Invoke($Control,@([EventArgs]::Empty))}}
        function Get-Row([string] $Id) {$ui.Grid.Rows | Where-Object {$_.Tag.Id -eq $Id}}
        function Get-Order {@($ui.Grid.Rows | ForEach-Object {$_.Tag.Id})}
        function Use-Installed([string] $Id,[string] $Status,[string[]] $Local=@(),[string[]] $Global=@()) {
            $setupFake.Inventory+=@{id=$Id;name=$Id;enabled=$true;globalOn=$true;local=$Local;global=$Global};if($Status){$setupFake.Status[$Id]=$Status}
        }
    }
    AfterEach {$ui.Form.Dispose();Remove-Variable setupFake -Scope Global}

    It 'opens with every command described and dated, and nothing ticked' {
        $ui.Grid.Rows.Count | Should Be 18
        @($ui.Grid.Rows | Where-Object {$_.Cells['Pick'].Value}).Count | Should Be 0
        @($ui.Grid.Rows | Where-Object {-not $_.Cells['Description'].Value -or -not $_.Cells['Updated'].Value}).Count | Should Be 0
        foreach($row in $ui.Grid.Rows){$row.Cells['Updated'].FormattedValue | Should Be $row.Cells['Updated'].Value.ToString('d MMM yyyy, HH:mm',[cultureinfo]::InvariantCulture)}
    }
    It 'shows where every command stands without ticking any' {
        Use-Installed 'canonical.dispatcher' 'update';Use-Installed 'canonical.undo-delete' 'current' @('ctrl+z');Use-Installed 'canonical.translate-en';Use-Installed 'canonical.ocr' 'current' @() @('meta+ctrl+t')
        $setupFake.Inventory[1].enabled=$false;$setupFake.Needs=@{'canonical.ocr'='Tesseract'}
        Open-Window
        (Get-Row 'canonical.dispatcher').Cells['Status'].Value | Should Be 'Update available'
        (Get-Row 'canonical.undo-delete').Cells['Status'].Value | Should Be 'Up to date, switched off'
        (Get-Row 'canonical.undo-delete').Cells['Use'].Value | Should Be 'Ctrl+Z in CopyQ'
        (Get-Row 'canonical.ocr').Cells['Status'].Value | Should Be "Up to date`nNeeds Tesseract"
        (Get-Row 'canonical.ocr').Cells['Use'].Value | Should Be 'Win+Ctrl+T anywhere'
        (Get-Row 'canonical.translate-en').Cells['Status'].Value | Should Be 'No longer in the suite'
        (Get-Row 'canonical.smart-title').Cells['Status'].Value | Should Be 'Not installed'
        @($ui.Grid.Rows | Where-Object {$_.Cells['Pick'].Value}).Count | Should Be 0
        $ui.Title.Text | Should Be '2 updates are ready'
        $ui.ApplyButton.Text | Should Be 'Update all 2 commands...'
    }
    It 'sorts by update, date and name, from the box or a column heading' {
        Use-Installed 'moonlander.cycle-case' 'update'
        Open-Window
        (Get-Order)[0] | Should Be 'moonlander.cycle-case'
        $ui.SortBox.SelectedIndex=1
        $dates=@($ui.Grid.Rows | ForEach-Object {$_.Cells['Updated'].Value})
        $dates[0] | Should BeGreaterThan $dates[-1]
        for($i=1;$i -lt $dates.Count;$i++){
            ($dates[$i-1] -ge $dates[$i]) | Should Be $true
            if($dates[$i-1] -eq $dates[$i]){([string]::Compare($ui.Grid.Rows[$i-1].Cells['Command'].Value,$ui.Grid.Rows[$i].Cells['Command'].Value,[StringComparison]::OrdinalIgnoreCase) -lt 0) | Should Be $true}
        }
        $ui.Grid.Sort($ui.Grid.Columns['Updated'],'Ascending')
        $ui.SortBox.SelectedIndex | Should Be -1
        $ui.Grid.Rows[0].Cells['Updated'].Value | Should Be $dates[-1]
        $ui.Grid.Sort($ui.Grid.Columns['Command'],'Ascending')
        $ui.SortBox.SelectedIndex | Should Be 2
        $names=@($ui.Grid.Rows | ForEach-Object {$_.Cells['Command'].Value});$names -join '|' | Should Be (($names | Sort-Object) -join '|')
        Open-Window
        (@($ui.Grid.Rows | ForEach-Object {$_.Cells['Command'].Value}) -join '|') | Should Be ($names -join '|')
    }
    It 'updates everything in one go: asks, installs, checks and says so' {
        Use-Installed 'canonical.dispatcher' 'update';Use-Installed 'canonical.translate-en';Use-Installed 'canonical.undo-delete' 'current';Use-Installed 'canonical.ocr' 'update';$setupFake.Needs=@{'canonical.ocr'='Tesseract'}
        Open-Window
        Push $ui.ApplyButton
        ($setupFake.Requests[0].ids -join ' ') | Should Be 'canonical.dispatcher'
        ($setupFake.Requests[0].retired -join ' ') | Should Be 'canonical.translate-en'
        $setupFake.Asked[0] | Should Match 'Make 2 changes'
        $setupFake.Installs | Should Be 1;$setupFake.Checks | Should Be 1
        $ui.Title.Text | Should Be 'Done: 2 changes made'
    }
    It 'changes nothing when the question is declined' {
        Use-Installed 'canonical.dispatcher' 'update';$setupFake.Confirm=$false;Open-Window
        (Get-Row 'canonical.dispatcher').Cells['Pick'].Value=$true
        Push $ui.ApplyButton
        $setupFake.Installs | Should Be 0
        (Get-Row 'canonical.dispatcher').Cells['Pick'].Value | Should Be $true
        $ui.ApplyButton.Text | Should Be 'Update 1 command...'
    }
    It 'installs only what is ticked, and says when there is nothing to change' {
        Use-Installed 'canonical.dispatcher' 'update';Use-Installed 'canonical.undo-delete' 'current';Open-Window
        (Get-Row 'canonical.smart-title').Cells['Pick'].Value=$true
        $ui.ApplyButton.Text | Should Be 'Install 1 command...'
        Push $ui.ApplyButton
        ($setupFake.Requests[0].ids -join ' ') | Should Be 'canonical.smart-title'
        @($ui.Grid.Rows | Where-Object {$_.Cells['Pick'].Value}).Count | Should Be 0
        (Get-Row 'canonical.undo-delete').Cells['Pick'].Value=$true
        Push $ui.ApplyButton
        $ui.Title.Text | Should Be 'Nothing to change';$setupFake.Installs | Should Be 1
        Push $ui.ClearButton
        $ui.ApplyButton.Text | Should Be 'Update 1 command...'
    }
    It 'names the missing tool instead of installing a ticked command' {
        $setupFake.Needs=@{'canonical.ocr'='Tesseract'};Open-Window
        (Get-Row 'canonical.ocr').Cells['Pick'].Value=$true
        Push $ui.ApplyButton
        $ui.Title.Text | Should Be 'A tool is missing'
        $ui.Text.Text | Should Match 'Copy Text in Image needs Tesseract'
        $setupFake.Asked.Count | Should Be 0;$setupFake.Installs | Should Be 0
    }
    It 'tells a failed installation from a failed check, and can repeat only the check' {
        Use-Installed 'canonical.dispatcher' 'update';Open-Window
        $ui.Menu['recheck'].Enabled | Should Be $false
        $setupFake.InstallError='COMMAND_STATE_CHANGED';Push $ui.ApplyButton
        $ui.Title.Text | Should Be 'Something changed in the meantime';$setupFake.Checks | Should Be 0
        $setupFake.InstallError='';$setupFake.CheckError='COPYQ_TIMEOUT';Push $ui.ApplyButton
        $ui.Title.Text | Should Be 'Installed, but not checked'
        $setupFake.CheckError='';$setupFake.Check.helpersPassed=$false;Push $ui.Menu['recheck']
        $ui.Title.Text | Should Be 'Installed, but something is not right'
        $setupFake.Check.helpersPassed=$true;Push $ui.Menu['recheck']
        $ui.Title.Text | Should Be 'Done: 1 command updated'
        $setupFake.Installs | Should Be 2;$setupFake.Checks | Should Be 3
    }
    It 'sends a shortcut only when it was edited, exactly as typed' {
        Use-Installed 'canonical.smart-title' 'current' @('del','ctrl+;','launch (z)') @('meta+f1');Open-Window
        $row=Get-Row 'canonical.smart-title'
        $row.Cells['Pick'].Value=$true;Push $ui.ApplyButton
        $setupFake.Requests[0].shortcuts.Count | Should Be 0
        Push $ui.Menu['shortcuts']
        $ui.Grid.Columns['Local'].Visible | Should Be $true
        $row.Cells['Pick'].Value=$false
        $row.Cells['Local'].Value='pgdown; Ctrl+;;Ctrl+,;ctrl++;Win+F9'
        $row.Cells['Pick'].Value | Should Be $true
        Push $ui.ApplyButton
        ($setupFake.Requests[1].shortcuts['canonical.smart-title'].local -join ' ') | Should Be 'pgdown Ctrl+; Ctrl+, ctrl++ Meta+F9'
        ($setupFake.Requests[1].shortcuts['canonical.smart-title'].global -join ' ') | Should Be 'meta+f1'
        $row.Cells['Local'].Value='';Push $ui.ApplyButton
        $setupFake.Requests[2].shortcuts['canonical.smart-title'].local.Count | Should Be 0
        $row.Cells['Local'].Value='Ctrl+Fooo';Push $ui.ApplyButton
        $ui.Text.Text | Should Match 'Ctrl\+Fooo';$setupFake.Requests.Count | Should Be 3
    }
    It 'keeps an unfinished shortcut edit while following CopyQ for the rest' {
        Use-Installed 'canonical.smart-title' 'current' @('ctrl+t');Use-Installed 'canonical.regex-search' 'current';Open-Window
        (Get-Row 'canonical.smart-title').Cells['Local'].Value='Ctrl+Alt+T'
        $setupFake.Inventory[0].local=@('ctrl+shift+t');$setupFake.Inventory[1].local=@('ctrl+f');Open-Window
        (Get-Row 'canonical.smart-title').Cells['Local'].Value | Should Be 'Ctrl+Alt+T'
        (Get-Row 'canonical.regex-search').Cells['Local'].Value | Should Be 'Ctrl+F'
    }
    It 'checks for updates with one button' {
        Use-Installed 'canonical.dispatcher' 'current';Open-Window
        $setupFake.Update=[pscustomobject]@{available=$false;updated=[datetime]'2026-12-25';changed=@()};$setupFake.Status['canonical.dispatcher']='update'
        Push $ui.CheckButton
        $ui.Title.Text | Should Be '1 update is ready';$ui.Text.Text | Should Match 'newest version'
        $setupFake.Update='UPDATE_CHECK_OFFLINE';Push $ui.CheckButton
        $ui.Title.Text | Should Be '1 update is ready';$ui.Text.Text | Should Match 'could not be reached'
        $setupFake.Update='UPDATE_LIST_INVALID';Push $ui.CheckButton
        $ui.Title.Text | Should Match 'made no sense'
    }
    It 'offers a newer version even when CopyQ is closed, and fetches it only on a second click' {
        $setupFake.Update=[pscustomobject]@{available=$true;updated=[datetime]'2099-01-01';changed=@('Undo Delete')};$setupFake.BridgeError='COPYQ_REQUEST_FAILED'
        Push $ui.CheckButton
        $ui.Title.Text | Should Be 'A newer version is on GitHub';$ui.CheckButton.Text | Should Be 'Get the new version'
        $setupFake.Pulled | Should Be 0;$setupFake.Opened.Count | Should Be 0;$ui.Restart | Should Be $false
        $ui.Package=$ui.Package.PSObject.Copy();$ui.Package.Root=Join-Path $TestDrive 'zip';[void](New-Item -ItemType Directory $ui.Package.Root)
        Push $ui.CheckButton
        $setupFake.Opened -join '' | Should Match '^https://github\.com/.+/archive/refs/heads/main\.zip$'
        $setupFake.Pulled | Should Be 0;$ui.Restart | Should Be $false
        [void](New-Item -ItemType Directory (Join-Path $ui.Package.Root '.git'))
        Push $ui.CheckButton
        $setupFake.Pulled | Should Be 1;$ui.Restart | Should Be $true
    }
    It 'says when CopyQ does not answer, without guessing about the commands' {
        Use-Installed 'canonical.dispatcher' 'update';Open-Window
        $setupFake.BridgeError='COPYQ_TIMEOUT';Open-Window
        $ui.Title.Text | Should Be 'CopyQ is not answering'
        (Get-Row 'canonical.dispatcher').Cells['Status'].Value | Should Be 'Not checked'
        $ui.ApplyButton.Enabled | Should Be $false;$ui.CheckButton.Enabled | Should Be $true
        $ui.ApplyButton.Text | Should Be 'Commands not checked';$ui.Text.Text | Should Match 'does not know whether they are up to date'
        $setupFake.BridgeError='';$setupFake.Status['canonical.dispatcher']='current';$setupFake.Update=[pscustomobject]@{available=$false;updated=[datetime]'2026-12-25';changed=@()};Push $ui.CheckButton
        $ui.ApplyButton.Text | Should Be 'Nothing to update'
    }
    It 'offers to start CopyQ when it is not running, and then reads the commands' {
        Use-Installed 'canonical.dispatcher' 'update'
        $setupFake.BridgeError='COPYQ_REQUEST_FAILED';Open-Window
        $ui.Title.Text | Should Be 'CopyQ is not running';$ui.ApplyButton.Text | Should Be 'Start CopyQ'
        $setupFake.Started | Should Be 0
        # Ticking a command cannot help while CopyQ is closed.
        (Get-Row 'canonical.dispatcher').Cells['Pick'].Value=$true;$ui.ApplyButton.Text | Should Be 'Start CopyQ'
        $setupFake.StartError='COPYQ_START_FAILED';Push $ui.ApplyButton
        $ui.Title.Text | Should Be 'CopyQ did not start';$ui.ApplyButton.Text | Should Be 'Start CopyQ'
        $setupFake.StartError='';Push $ui.ApplyButton
        $setupFake.Started | Should Be 2;$setupFake.Installs | Should Be 0
        $ui.Title.Text | Should Be '1 update is ready';$ui.ApplyButton.Text | Should Be 'Update 1 command...'
        # It can also close while the window is open.
        $setupFake.BridgeError='COPYQ_REQUEST_FAILED';Push $ui.ApplyButton
        $ui.ApplyButton.Text | Should Be 'Start CopyQ';$setupFake.Installs | Should Be 0
    }
    It 'loads saved choices, skips retired commands and refuses unknown ones' {
        Open-Window
        $path=Join-Path $TestDrive 'choices.json'
        $profile=New-CopyQSetupProfile -Commands @('canonical.smart-title','canonical.translate-en');$profile.shortcuts=@{'canonical.smart-title'=@{local=@('Ctrl+T');global=@()}}
        Save-CopyQSetupProfile $profile $path
        & $window {param($path) Import-CopyQChoice $path} $path
        @($ui.Grid.Rows | Where-Object {$_.Cells['Pick'].Value} | ForEach-Object {$_.Tag.Id}) -join ' ' | Should Be 'canonical.smart-title'
        (Get-Row 'canonical.smart-title').Cells['Local'].Value | Should Be 'Ctrl+T'
        Save-CopyQSetupProfile (New-CopyQSetupProfile -Commands @('canonical.never-existed')) $path
        {& $window {param($path) Import-CopyQChoice $path} $path} | Should Throw 'UNKNOWN_COMMAND'
    }
    It 'ticks the essentials and undoes the last installation from the menu' {
        Open-Window
        Push $ui.Menu['essentials']
        @($ui.Grid.Rows | Where-Object {$_.Cells['Pick'].Value}).Count | Should Be 4
        Mock Get-CopyQSetupRestorePoint -ModuleName CopyQ.SetupWindow {$null}
        Push $ui.Menu['undo'];$ui.Title.Text | Should Be 'Nothing to undo'
        Mock Get-CopyQSetupRestorePoint -ModuleName CopyQ.SetupWindow {[pscustomobject]@{receipt='synthetic\receipt.json';timestamp=[datetime]'2026-12-25T12:21:00';count=3}}
        Mock Restore-CopyQSetupCommands -ModuleName CopyQ.SetupWindow {[pscustomobject]@{result='restored'}}
        Push $ui.Menu['undo']
        $setupFake.Asked[-1] | Should Match '25 Dec 2026, 12:21'
        $ui.Title.Text | Should Be 'Your previous commands are back'
        Assert-MockCalled Restore-CopyQSetupCommands -ModuleName CopyQ.SetupWindow -Times 1 -Exactly -Scope It
    }
}
