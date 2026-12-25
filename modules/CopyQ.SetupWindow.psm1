#Requires -Version 7.2
# The Setup window: what it shows and says. What it does is in CopyQ.Setup.psm1.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'CopyQ.Setup.psm1')
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

$script:ui = $null
$script:Essentials = @('canonical.dispatcher','canonical.undoable-delete-listener','canonical.undo-delete','canonical.show-frequent')
$script:Descriptions = @{
    'canonical.dispatcher'='Keeps secrets out of saved history, sorts copies into tabs and builds the Frequent list.'
    'canonical.secret-protection'='Only keeps secrets out of saved history. Use it instead of Clipboard Router, not with it.'
    'canonical.undoable-delete-listener'='Moves deleted items to a trash tab, so that Undo Delete can bring them back.'
    'canonical.undo-delete'='Brings back what you deleted last.'
    'canonical.html-sanitizer'='Removes text and background colours from copied web text.'
    'canonical.markdown-render'='Shows copied Markdown with its formatting.'
    'canonical.pygments-highlight'='Shows a copied piece of code in colour.'
    'canonical.ocr'='Copies the English and Hebrew text in a picture.'
    'canonical.copy-json'='Copies whole items, with pictures and formatting, as JSON.'
    'canonical.paste-json'='Brings back items that were copied as JSON.'
    'canonical.regex-search'='Searches all your tabs at once.'
    'canonical.smart-title'='Changes selected text to Title Case.'
    'canonical.toggle-case'='Switches selected text between UPPER and lower case.'
    'canonical.show-frequent'='Opens the list of what you copy most. Needs Clipboard Router.'
    'canonical.copy-and-search'='Searches the web for the selected text.'
    'moonlander.smart-title'='Title Case from a Moonlander keyboard.'
    'moonlander.cycle-case'='Changes case from a Moonlander keyboard.'
    'moonlander.hebrew-layout'='Fixes text typed in the wrong keyboard language, from a Moonlander keyboard.'
}

#region Words. No window needed, so tests can call these directly.
function Format-CopyQCount([int] $Count, [string] $Noun = 'command') { "$Count $Noun$(if ($Count -ne 1) {'s'})" }

function Format-CopyQDate([datetime] $Date) { $Date.ToLocalTime().ToString('d MMM yyyy, HH:mm',[cultureinfo]::InvariantCulture) }

# CopyQ stores ctrl+shift+t and calls the Windows key Meta.
function Format-CopyQShortcut([string] $Shortcut) {
    [regex]::Replace($Shortcut,'(?<=^|\+| )[a-z]',{param($match) $match.Value.ToUpperInvariant()}) -creplace '(?<=^|\+)Meta\+','Win+'
}

function New-CopyQMessage([string] $Title, [string[]] $Lines) { [pscustomobject]@{Title=$Title;Text=(@($Lines | Where-Object {$_}) -join "`n")} }

# $Online: $null when GitHub was not asked, 'newest', 'offline', 'missing', or what Get-CopyQSetupUpdate found.
function Get-CopyQOverview([int] $Installed, [int] $Updates, [string[]] $Retired, [string[]] $Blocked, [datetime] $Version, $Online) {
    $Retired=@($Retired | Where-Object {$_});$Blocked=@($Blocked | Where-Object {$_})
    $date=Format-CopyQDate $Version
    if ($Online -isnot [string] -and $null -ne $Online -and $Online.available) {
        return New-CopyQMessage 'A newer version is on GitHub' @(
            "It is from $(Format-CopyQDate $Online.updated). $(if ($Online.changed.Count) {"Changed: $($Online.changed -join ', ')."} else {'Only Setup itself changed.'})"
            'Press Get the new version. Your commands stay as they are until you update them.')
    }
    $source=switch ($Online) {
        'newest' {"This is the newest version, from $date."}
        'offline' {"Setup could not check for a newer version: GitHub could not be reached. Your commands were only compared with the version on this PC, from $date."}
        'missing' {"Setup could not check for a newer version: GitHub has no list of updates. Your commands were only compared with the version on this PC, from $date."}
        default {"Compared with the version on this PC, from $date. Check for updates also asks GitHub."}
    }
    $left=if ($Blocked.Count) {"Left out because a tool is missing: $($Blocked -join ', ')."}
    $gone=if ($Retired.Count) {"This includes removing $($Retired -join ', '), which is no longer part of the suite."}
    if ($Updates) {
        $title=if ($Updates -eq 1) {'1 update is ready'} else {"$Updates updates are ready"}
        return New-CopyQMessage $title @("Press the blue button to update everything, or tick only what you want.",$gone,$left,$source)
    }
    if (-not $Installed) {return New-CopyQMessage 'Choose the commands you want' @('Tick them, then press Install. Not sure? More > Tick the essentials is a good start.',$source)}
    New-CopyQMessage 'Your commands are up to date' @($left,$source)
}

# What an installation would change, for the question before it.
function Get-CopyQPlan($Preview, $Names, [string[]] $Asked) {
    $name={param($ids) @($ids | Where-Object {$_} | ForEach-Object {if ($Names.Contains($_)) {$Names[$_]} else {$_}}) -join ', '}
    $added=@($Preview.added | Where-Object {$_});$updated=@($Preview.updated | Where-Object {$_});$removed=@($Preview.removed | Where-Object {$_});$replaced=@($Preview.replacedProtection | Where-Object {$_})
    $total=$added.Count+$updated.Count+$removed.Count
    $kinds=@($added.Count,$updated.Count,$removed.Count | Where-Object {$_}).Count
    $count=Format-CopyQCount $total
    $action,$done=if ($total -eq 0) {'Correct the order','the order is correct'} elseif ($kinds -gt 1) {"Make $total changes","$total changes made"}
        elseif ($added.Count) {"Install $count","$count installed"} elseif ($updated.Count) {"Update $count","$count updated"} else {"Remove $count","$count removed"}
    $partners=@($Preview.selected | Where-Object {$_ -and $_ -notin $Asked -and ($_ -in $added -or $_ -in $updated)})
    $lines=[Collections.Generic.List[string]]::new()
    if ($added.Count) {$lines.Add('Install: '+(& $name $added))}
    if ($updated.Count) {$lines.Add('Update: '+(& $name $updated))}
    if ($removed.Count) {$lines.Add('Remove, no longer part of the suite: '+(& $name $removed))}
    if ($replaced.Count) {$lines.Add('Remove, because only one protection command can work at a time: '+(& $name $replaced))}
    if ($total -eq 0) {$lines.Add('Move the protection command to the top of the list, so that it runs before the others.')}
    if ($partners.Count) {$lines.Add('Included because your choice needs it: '+(& $name $partners))}
    $off=& $name $Preview.keptDisabled;if ($off) {$lines.Add("Stays switched off, as you left it: $off")}
    $off=& $name $Preview.keptGlobalOff;if ($off) {$lines.Add("Its shortcut stays switched off, as you left it: $off")}
    $lines.Add('')
    if ($updated.Count) {$lines.Add('Your shortcuts are kept. Other changes you made inside these commands are replaced.')}
    $lines.Add("Your other $(Format-CopyQCount $Preview.preserved) $(if ($Preview.preserved -eq 1) {'stays'} else {'stay'}) as $(if ($Preview.preserved -eq 1) {'it is'} else {'they are'}). A backup is saved first, so you can undo this.")
    if ($Preview.needsRestart) {$lines.Add('Afterwards, exit CopyQ and start it again.')}
    [pscustomobject]@{Title="$action`?";Action=$action;Done=$done;Text=($lines -join "`n");Changes=$Preview.before -cne $Preview.candidate}
}

function Get-CopyQResult($Check, [string] $Done, [bool] $NeedsRestart) {
    $missing=@($Check.missingDependencies | Where-Object {$_})
    $retry='More > Check the last installation again repeats the check without installing anything.'
    if (-not $Check.definitionsVerified) {return New-CopyQMessage 'Installed, but something is not right' @('The commands in CopyQ are not the ones Setup installed. Another program or window may have changed them. Press Check for updates to see where things stand.')}
    if (-not $Check.helpersPassed) {return New-CopyQMessage 'Installed, but something is not right' @('A command failed its own check. More > Technical details names it.',$retry)}
    if (-not $Check.dependencyChecksRun) {return New-CopyQMessage 'Installed, but not fully checked' @('Setup could not check the tools these commands need.',$retry)}
    if ($missing.Count) {return New-CopyQMessage 'Installed, but a tool is missing' @("Needed: $($missing -join ', ').",$retry)}
    New-CopyQMessage "Done: $Done" @(
        $(if ($NeedsRestart) {'One step left: exit CopyQ completely and start it again, so that Undo works.'})
        'Setup checked that CopyQ has the right commands. It cannot test copying and pasting, so try the ones you use.'
        'To go back, use More > Undo the last installation.')
}

function Get-CopyQProblem([string] $Reason) {
    $quoted=if ($Reason -match '^[A-Z_]+: (.+)') {$Matches[1]} else {''}
    switch -Regex ($Reason) {
        '; rollback: restored;' {return New-CopyQMessage 'The installation failed' @('Your previous commands were put back and checked. More > Technical details has the reason.')}
        '; rollback: not-required;' {return New-CopyQMessage 'The installation failed' @('Nothing was changed. More > Technical details has the reason.')}
        '; rollback: refused-drift;' {return New-CopyQMessage 'The installation failed' @('CopyQ now has neither your previous commands nor the new ones, so Setup left them alone. Look at them in CopyQ (F6).','Your previous commands are saved in before.ini, in the folder named in More > Technical details.')}
        '; rollback: unverified;' {return New-CopyQMessage 'The installation failed' @('Setup could not confirm which commands CopyQ has now. Make sure CopyQ is running, then use More > Undo the last installation.')}
        'COPYQ_NOT_INSTALLED' {return New-CopyQMessage 'CopyQ is not installed' @('Install CopyQ 16.0.0 and start it, then press Check for updates. If it is in an unusual folder, add that folder to PATH and open Setup again.')}
        'COPYQ_REQUEST_FAILED' {return New-CopyQMessage 'CopyQ is not running' @('Setup needs it to see which commands you have. Press Start CopyQ.')}
        'COPYQ_TIMEOUT' {return New-CopyQMessage 'CopyQ is not answering' @('Setup could not read your commands, so it does not know whether they are up to date.','Exit CopyQ and start it again, then press Check for updates.')}
        'COPYQ_START_FAILED' {return New-CopyQMessage 'CopyQ did not start' @('Start it yourself, for example from the Start menu. Then press Check for updates.')}
        'COPYQ_16_REQUIRED' {return New-CopyQMessage 'This needs CopyQ 16.0.0' @('You have another version of CopyQ. Nothing was changed.')}
        'DEPENDENCIES_MISSING' {return New-CopyQMessage 'A tool is missing' @($quoted,'Nothing was changed. Install the tool (More > Help says where to get it), or untick the command.')}
        'PROTECTION_CONFLICT' {return New-CopyQMessage 'Choose one protection command' @('Tick either Clipboard Router or Secret Protection (Standalone), not both. Show Frequent needs Clipboard Router.')}
        'PROFILE_SHORTCUT_INVALID' {return New-CopyQMessage 'That shortcut will not work' @("CopyQ does not know this shortcut: $quoted","Write it like Ctrl+Shift+T, or leave the box empty for no shortcut.")}
        'SHORTCUT_CONFLICT' {return New-CopyQMessage 'Two commands would share a shortcut' @("$quoted.",'Change one of them with More > Change shortcuts, or in CopyQ (F6). Nothing was changed.')}
        'COMMAND_ROUNDTRIP_UNSTABLE' {return New-CopyQMessage 'Setup stopped before changing anything' @('CopyQ cannot save and reload your commands without altering one of them.')}
        'COMMAND_STATE_CHANGED|PACKAGE_CHANGED' {return New-CopyQMessage 'Something changed in the meantime' @('The commands in CopyQ, or Setup''s own files, are no longer what you were shown. Nothing was installed. Please try again.')}
        'NAME_CONFLICT|DUPLICATE_IDENTITY' {return New-CopyQMessage 'Two commands are in each other''s way' @('CopyQ has the same command twice, or another command with the same name. Remove or rename one in CopyQ (F6). Nothing was changed.')}
        'UNKNOWN_COMMAND|^PROFILE_' {return New-CopyQMessage 'That file cannot be used' @('It is not a file of saved choices, or it names a command this version does not have.')}
        'NOTHING_TO_UNDO' {return New-CopyQMessage 'Nothing to undo' @('No earlier installation matches the commands in CopyQ now. They may have been changed since, and Setup does not overwrite that.')}
        'UPDATE_PULL_FAILED' {return New-CopyQMessage 'The new version could not be fetched' @('Git left this folder as it was. More > Technical details has what it said.')}
        'UPDATE_GIT_MISSING' {return New-CopyQMessage 'The new version could not be fetched' @('This folder is a Git copy, but Git for Windows was not found.')}
        'UPDATE_LIST_INVALID' {return New-CopyQMessage 'GitHub''s answer made no sense' @('The list of updates could not be read. Your commands were not changed.')}
        default {return New-CopyQMessage 'Setup stopped' @('Something unexpected happened, and Setup cannot say that it worked. More > Technical details has the reason.')}
    }
}
#endregion

#region Window
function Show-CopyQMessage($Message) {
    $script:ui.Title.Text=$Message.Title;$script:ui.Text.Text=$Message.Text
    $script:ui.Form.PerformLayout();$script:ui.Form.Update()
}

# Runs one thing the user asked for, with the window locked meanwhile.
function Invoke-CopyQStep([scriptblock] $Step) {
    if ($script:ui.Busy) {return}
    $script:ui.Busy=$true;$script:ui.Form.UseWaitCursor=$true;$script:ui.Controls.Enabled=$false;$script:ui.CheckButton.Enabled=$false
    try {& $Step} catch {
        $script:ui.Details=$_.Exception.Message
        if ($_.Exception.Message -ceq 'COPYQ_REQUEST_FAILED') {$script:ui.NotRunning=$true}
        Show-CopyQMessage (Get-CopyQProblem $_.Exception.Message)
    } finally {
        $script:ui.Busy=$false;$script:ui.Form.UseWaitCursor=$false;$script:ui.Controls.Enabled=$true;$script:ui.CheckButton.Enabled=$true
        Update-CopyQButtons
    }
}

function Get-CopyQContext {
    if (-not $script:ui.Context) {$script:ui.Context=New-CopyQSetupContext -Root $script:ui.Package.Root}
    $script:ui.Context
}

function Get-CopyQRow([scriptblock] $Where) {foreach ($row in $script:ui.Grid.Rows) {if (& $Where $row $row.Tag) {$row}}}

function Set-CopyQRow($Row, [string] $Kind, $Installed, [string] $Need) {
    $state=$Row.Tag;$state.Kind=$Kind;$state.Need=$Need;$state.Installed=$Installed
    $status=switch ($Kind) {'update' {'Update available'} 'retired' {'No longer in the suite'} 'current' {'Up to date'} 'none' {'Not installed'} default {'Not checked'}}
    if ($Installed -and -not $Installed.enabled) {$status+=', switched off'}
    if ($Need) {$status+="`nNeeds $Need"}
    $Row.Cells['Status'].Value=$status
    $bold=$Kind -in 'update','retired'
    $Row.Cells['Status'].Style.ForeColor=if ($bold) {[Drawing.Color]::FromArgb(0,84,166)} elseif ($Kind -eq 'current') {[Drawing.Color]::FromArgb(16,110,50)} else {[Drawing.Color]::FromArgb(90,90,90)}
    $Row.Cells['Status'].Style.SelectionForeColor=$Row.Cells['Status'].Style.ForeColor
    $Row.Cells['Status'].Style.Font=if ($bold) {$script:ui.Bold} else {$null}
    # A shortcut the user is editing stays; an untouched one follows CopyQ.
    foreach ($scope in 'Local','Global') {
        $now=@(@(if ($Installed) {$Installed.($scope.ToLowerInvariant())} else {$state.Default[$scope]}) | ForEach-Object {Format-CopyQShortcut $_}) -join '; '
        $cell=$Row.Cells[$scope]
        if ([string]$cell.Value -ceq [string]$cell.Tag) {$cell.Value=$now}
        $cell.Tag=$now
    }
    $uses=@(if ($state.Automatic) {'Automatic'}
        if ($Row.Cells['Local'].Tag) {($Row.Cells['Local'].Tag -replace '; ',' or ')+' in CopyQ'}
        if ($Row.Cells['Global'].Tag -and (-not $Installed -or $Installed.globalOn)) {($Row.Cells['Global'].Tag -replace '; ',' or ')+' anywhere'})
    $Row.Cells['Use'].Value=if ($uses.Count) {$uses -join "`n"} else {'Right-click menu'}
}

function Add-CopyQRow([string] $Id, [string] $Name, [string] $Description, $Updated, [string] $Ini) {
    $field={param([string] $Key) $match=[regex]::Match($Ini,"(?m)^$Key=(.*?)\r?$");if ($match.Success) {$match.Groups[1].Value}}
    $row=$script:ui.Grid.Rows[$script:ui.Grid.Rows.Add()]
    $row.Tag=@{Id=$Id;Kind='unknown';Need='';Installed=$null;Automatic=(& $field 'Automatic') -eq 'true' -or (& $field 'IsScript') -eq 'true'
        Default=@{Local=@((& $field 'Shortcut') -split ',\s*' | Where-Object {$_});Global=@((& $field 'GlobalShortcut') -split ',\s*' | Where-Object {$_})}}
    $row.Cells['Pick'].Value=$false;$row.Cells['Command'].Value=$Name;$row.Cells['Description'].Value=$Description
    if ($Updated) {$row.Cells['Updated'].Value=([datetime]$Updated).ToLocalTime()}
    Set-CopyQRow $row 'unknown' $null ''
    $row
}

function Sort-CopyQRows {
    $column,$direction=switch ($script:ui.SortBox.SelectedIndex) {0 {'Status','Ascending'} 1 {'Updated','Descending'} 2 {'Command','Ascending'} default {return}}
    $script:ui.Grid.Sort($script:ui.Grid.Columns[$column],[ComponentModel.ListSortDirection]$direction)
}

# Reads CopyQ again and shows where every command stands.
function Update-CopyQRows {
    try {$status=Get-CopyQSetupStatus (Get-CopyQContext);$script:ui.NotRunning=$false} catch {
        $script:ui.NotRunning=$_.Exception.Message -ceq 'COPYQ_REQUEST_FAILED'
        foreach ($row in $script:ui.Grid.Rows) {Set-CopyQRow $row 'unknown' $null ''}
        throw
    }
    $script:ui.Loading=$true
    try {
        $installed=@{};foreach ($entry in $status.inventory) {if ($entry.id) {$installed[$entry.id]=$entry}}
        foreach ($entry in $script:ui.Package.Retired) {
            $row=Get-CopyQRow {param($r,$s) $s.Id -eq $entry.identity}
            if (-not $installed.Contains($entry.identity)) {if ($row) {$script:ui.Grid.Rows.Remove($row)};continue}
            if (-not $row) {$row=Add-CopyQRow $entry.identity $entry.name 'Was dropped from the suite. Updating removes it from CopyQ.' $null ''}
            Set-CopyQRow $row 'retired' $installed[$entry.identity] ''
        }
        foreach ($row in Get-CopyQRow {param($r,$s) $s.Kind -ne 'retired'}) {
            $id=$row.Tag.Id;$kind=if ($installed.Contains($id)) {$status.status.$id} else {'none'}
            Set-CopyQRow $row $kind $installed[$id] ([string]$status.needs[$id])
        }
        Sort-CopyQRows
        $script:ui.Grid.ClearSelection()
    } finally {$script:ui.Loading=$false}
}

function Get-CopyQReady {Get-CopyQRow {param($r,$s) $s.Kind -in 'update','retired' -and -not $s.Need}}
function Get-CopyQTicked {Get-CopyQRow {param($r) $r.Cells['Pick'].Value}}

function Show-CopyQOverview {
    $names={param($rows) @($rows | Where-Object {$_} | ForEach-Object {$_.Cells['Command'].Value})}
    Show-CopyQMessage (Get-CopyQOverview -Installed @(Get-CopyQRow {param($r,$s) $s.Installed}).Count -Updates @(Get-CopyQReady).Count `
        -Retired (& $names (Get-CopyQRow {param($r,$s) $s.Kind -eq 'retired'})) -Blocked (& $names (Get-CopyQRow {param($r,$s) $s.Kind -eq 'update' -and $s.Need})) `
        -Version $script:ui.Package.Updated -Online $script:ui.Online)
}

function Update-CopyQButtons {
    $ticked=@(Get-CopyQTicked);$button=$script:ui.ApplyButton
    if ($script:ui.NotRunning) {
        $button.Text='Start CopyQ';$button.Enabled=$true
    } elseif ($ticked.Count) {
        $kinds=@($ticked | ForEach-Object {if ($_.Tag.Kind -eq 'none') {'Install'} elseif ($_.Tag.Kind -eq 'retired') {'Remove'} else {'Update'}} | Sort-Object -Unique)
        $button.Text="$(if ($kinds.Count -eq 1) {$kinds[0]} else {'Install or update'}) $(Format-CopyQCount $ticked.Count)..."
        $button.Enabled=$true
    } else {
        $ready=@(Get-CopyQReady).Count
        $button.Text=if ($ready -gt 1) {"Update all $(Format-CopyQCount $ready)..."} elseif ($ready) {'Update 1 command...'} elseif (@(Get-CopyQRow {param($r,$s) $s.Kind -eq 'unknown'}).Count) {'Commands not checked'} else {'Nothing to update'}
        $button.Enabled=$ready -gt 0
    }
    $button.BackColor=if ($button.Enabled) {[Drawing.Color]::FromArgb(0,95,184)} else {[Drawing.Color]::FromArgb(225,225,225)}
    $script:ui.ClearButton.Enabled=$ticked.Count -gt 0
    $script:ui.CheckButton.Text=if ($script:ui.Online -isnot [string] -and $null -ne $script:ui.Online) {'Get the new version'} else {'Check for updates'}
    $script:ui.Menu['recheck'].Enabled=$null -ne $script:ui.LastProfile
}

# A semicolon straight after a modifier, as in Ctrl+;, is the key itself.
function Split-CopyQShortcuts([string] $Text) {@($Text -split '(?<!(?:Ctrl|Alt|Shift|Meta|Win|Num)\+);' | ForEach-Object {$_.Trim() -replace '(?<=^|\+)Win\+','Meta+'} | Where-Object {$_})}

function Get-CopyQChoice($Rows) {
    [void]$script:ui.Grid.EndEdit()
    $profile=New-CopyQSetupProfile -Commands @($Rows | ForEach-Object {$_.Tag.Id}) -PackageDigest $script:ui.Package.Digest
    foreach ($row in $Rows) {
        $state=$row.Tag;$edited=$false;$shortcuts=@{}
        foreach ($scope in 'Local','Global') {
            $key=$scope.ToLowerInvariant();$cell=$row.Cells[$scope]
            if ([string]$cell.Value -cne [string]$cell.Tag) {
                $edited=$true;$shortcuts[$key]=@(Split-CopyQShortcuts $cell.Value);Assert-CopyQSetupShortcut $shortcuts[$key]
            } else {$shortcuts[$key]=@(if ($state.Installed) {$state.Installed.$key} else {$state.Default[$scope]})}
        }
        if ($edited -and $state.Kind -ne 'retired') {$profile.shortcuts[$state.Id]=$shortcuts}
    }
    Assert-CopyQSetupProfile $profile
    $profile
}

function Set-CopyQTicks([scriptblock] $Where) {
    [void]$script:ui.Grid.EndEdit()
    $script:ui.Loading=$true
    try {foreach ($row in $script:ui.Grid.Rows) {$row.Cells['Pick'].Value=[bool](& $Where $row $row.Tag)}} finally {$script:ui.Loading=$false}
    Update-CopyQButtons
}

# TaskDialog, because a message box can only say Yes and No.
function Confirm-CopyQChange([string] $Title, [string] $Text, [string] $Action) {
    $page=[Windows.Forms.TaskDialogPage]::new();$page.Caption='CopyQ Command Suite';$page.Heading=$Title;$page.Text=$Text;$page.AllowCancel=$true
    $go=[Windows.Forms.TaskDialogButton]::new($Action);$page.Buttons.Add($go);$page.Buttons.Add([Windows.Forms.TaskDialogButton]::Cancel);$page.DefaultButton=$go
    [Windows.Forms.TaskDialog]::ShowDialog($script:ui.Form,$page) -eq $go
}

function Open-CopyQ {
    Show-CopyQMessage (New-CopyQMessage 'Starting CopyQ...' @('This can take a few seconds.'))
    Start-CopyQSetupServer (Get-CopyQContext) {[Windows.Forms.Application]::DoEvents()}
    Update-CopyQRows
    Show-CopyQOverview
}

function Start-CopyQChange {
    $rows=@(Get-CopyQTicked);if (-not $rows.Count) {$rows=@(Get-CopyQReady)}
    if (-not $rows.Count) {return}
    $profile=Get-CopyQChoice $rows;$context=Get-CopyQContext
    $preview=Get-CopyQSetupPreview $context $profile
    $script:ui.Details=$preview | Select-Object * -ExcludeProperty before,candidate | ConvertTo-Json -Depth 5
    $names=@{};foreach ($entry in @($script:ui.Package.Catalog)) {$names[$entry.id]=$entry.name};foreach ($entry in $script:ui.Package.Retired) {$names[$entry.identity]=$entry.name}
    if ($preview.missingDependencies.Count) {
        $blocked=@($rows | Where-Object {$_.Tag.Need} | ForEach-Object {"$($_.Cells['Command'].Value) needs $($_.Tag.Need)."})
        throw "DEPENDENCIES_MISSING: $(if ($blocked.Count) {$blocked -join ' '} else {$preview.missingDependencies -join ', '})"
    }
    $plan=Get-CopyQPlan $preview $names $profile.commands
    if (-not $plan.Changes) {Show-CopyQMessage (New-CopyQMessage 'Nothing to change' @('The commands you ticked are already up to date.'));return}
    if (-not (Confirm-CopyQChange $plan.Title $plan.Text $plan.Action)) {return}
    Show-CopyQMessage (New-CopyQMessage 'Installing...' @('This takes a few seconds.'))
    $result=Install-CopyQSetupSelection $context $preview
    $script:ui.LastProfile=$profile;$script:ui.LastDone=$plan.Done;$script:ui.NeedsRestart=$preview.needsRestart
    Set-CopyQTicks {$false}
    $script:ui.Details="Backup and receipt: $($result.receipt)"
    Test-CopyQLast
}

function Test-CopyQLast {
    try {
        $check=Test-CopyQSetupInstallation (Get-CopyQContext) $script:ui.LastProfile
        Update-CopyQRows
    } catch {
        $script:ui.Details=(@($script:ui.Details,$_.Exception.Message) -join "`n")
        Show-CopyQMessage (New-CopyQMessage 'Installed, but not checked' @((Get-CopyQProblem $_.Exception.Message).Text,'The commands are installed. More > Check the last installation again repeats only the check.'))
        return
    }
    $script:ui.Details=(@($script:ui.Details,($check | ConvertTo-Json -Depth 5)) -join "`n")
    Show-CopyQMessage (Get-CopyQResult $check $script:ui.LastDone $script:ui.NeedsRestart)
}

function Start-CopyQUpdateCheck {
    if ($script:ui.Online -isnot [string] -and $null -ne $script:ui.Online) {Get-CopyQNewVersion;return}
    Show-CopyQMessage (New-CopyQMessage 'Checking...' @('Asking GitHub for a newer version, and CopyQ for your commands.'))
    try {
        $found=Get-CopyQSetupUpdate $script:ui.Package {[Windows.Forms.Application]::DoEvents()}
        $script:ui.Online=if ($found.available) {$found} else {'newest'}
    } catch {
        $script:ui.Online=switch ($_.Exception.Message) {'UPDATE_CHECK_OFFLINE' {'offline'} 'UPDATE_LIST_MISSING' {'missing'} default {throw}}
    }
    # A newer version is worth saying even when CopyQ does not answer.
    try {Update-CopyQRows} catch {if ($script:ui.Online -is [string]) {throw}}
    Show-CopyQOverview
}

function Get-CopyQNewVersion {
    if (-not (Test-Path -LiteralPath (Join-Path $script:ui.Package.Root '.git'))) {
        Open-CopyQPage '/archive/refs/heads/main.zip'
        Show-CopyQMessage (New-CopyQMessage 'Your browser is downloading the new version' @('Extract the ZIP, then open CopyQ-Setup.cmd in the new folder. This window is still the old version, so close it.'))
        return
    }
    Show-CopyQMessage (New-CopyQMessage 'Getting the new version...' @('Setup opens again when it is here.'))
    Update-CopyQSetupPackage $script:ui.Package {[Windows.Forms.Application]::DoEvents()}
    $script:ui.Restart=$true;$script:ui.Busy=$false;$script:ui.Form.Close()
}

function Undo-CopyQLast {
    $point=Get-CopyQSetupRestorePoint (Get-CopyQContext)
    if (-not $point) {throw 'NOTHING_TO_UNDO'}
    $when=$point.timestamp.ToString('d MMM yyyy, HH:mm',[cultureinfo]::InvariantCulture)
    if (-not (Confirm-CopyQChange 'Undo the last installation?' "CopyQ gets back the commands it had before $when. Your clipboard history is not touched." 'Undo the installation')) {return}
    $script:ui.Details=Restore-CopyQSetupCommands (Get-CopyQContext) $point.receipt | ConvertTo-Json
    $script:ui.LastProfile=$null
    Update-CopyQRows
    Show-CopyQMessage (New-CopyQMessage 'Your previous commands are back' @("They are the ones from before $when.",'Exit CopyQ and start it again if Undo Delete was among the changes.'))
}

function Open-CopyQPage([string] $Path) {Start-Process ($script:ui.Package.Repository+$Path)}

function Show-CopyQShortcuts([bool] $Show) {
    $script:ui.Menu['shortcuts'].Checked=$Show
    $script:ui.Grid.Columns['Local'].Visible=$Show;$script:ui.Grid.Columns['Global'].Visible=$Show;$script:ui.Grid.Columns['Use'].Visible=-not $Show
}

function Import-CopyQChoice([string] $Path) {
    $profile=Read-CopyQSetupProfile $Path
    $chosen=(Split-CopyQSetupRetired $script:ui.Package $profile.commands).commands
    if (@($chosen | Where-Object {$_ -notin $script:ui.Package.Catalog.id}).Count) {throw 'UNKNOWN_COMMAND'}
    Set-CopyQTicks {param($r,$s) $s.Id -in $chosen}
    foreach ($row in Get-CopyQTicked) {
        if (-not $profile.shortcuts.Contains($row.Tag.Id)) {continue}
        $wanted=$profile.shortcuts[$row.Tag.Id]
        $script:ui.Loading=$true
        try {$row.Cells['Local'].Value=$wanted.local -join '; ';$row.Cells['Global'].Value=$wanted.global -join '; '} finally {$script:ui.Loading=$false}
    }
    Show-CopyQMessage (New-CopyQMessage 'Your saved choices are ticked' @('Press the blue button to install or update them.'))
}

function Select-CopyQFile([Windows.Forms.FileDialog] $Dialog) {
    $Dialog.Filter='Saved choices (*.json)|*.json'
    try {if ($Dialog.ShowDialog($script:ui.Form) -eq 'OK') {$Dialog.FileName}} finally {$Dialog.Dispose()}
}

function Export-CopyQChoice {
    $rows=@(Get-CopyQTicked);if (-not $rows.Count) {$rows=@(Get-CopyQRow {param($r,$s) $s.Installed -and $s.Kind -ne 'retired'})}
    if (-not $rows.Count) {Show-CopyQMessage (New-CopyQMessage 'Nothing to save yet' @('Tick the commands you want to remember.'));return}
    $profile=Get-CopyQChoice $rows
    # The file also remembers shortcuts nobody edited just now.
    foreach ($row in $rows) {if (-not $profile.shortcuts.Contains($row.Tag.Id) -and $row.Tag.Installed) {$profile.shortcuts[$row.Tag.Id]=@{local=@($row.Tag.Installed.local);global=@($row.Tag.Installed.global)}}}
    $path=Select-CopyQFile ([Windows.Forms.SaveFileDialog]@{FileName='copyq-choices.json'})
    if ($path) {Save-CopyQSetupProfile $profile $path;Show-CopyQMessage (New-CopyQMessage 'Your choices are saved' @("$(Format-CopyQCount $rows.Count) and their shortcuts. The file holds no commands and nothing you copied."))}
}

function Show-CopyQDetails {
    $window=[Windows.Forms.Form]@{Text='Technical details';Size=[Drawing.Size]::new(760,460);StartPosition='CenterParent';Font=$script:ui.Form.Font;ShowInTaskbar=$false;MinimizeBox=$false;KeyPreview=$true}
    $window.Controls.Add([Windows.Forms.TextBox]@{Multiline=$true;ReadOnly=$true;ScrollBars='Both';WordWrap=$false;Dock='Fill';Font=[Drawing.Font]::new('Consolas',10);Text=($(if ($script:ui.Details) {$script:ui.Details} else {'Nothing to show yet.'}) -replace "`r?`n","`r`n")})
    $window.Add_KeyDown({param($sender,$event) if ($event.KeyCode -eq 'Escape') {$sender.Close()}})
    try {[void]$window.ShowDialog($script:ui.Form)} finally {$window.Dispose()}
}

function New-CopyQSetupWindow([string] $Root, [switch] $JustUpdated) {
    [Windows.Forms.Application]::EnableVisualStyles()
    $package=Get-CopyQSetupPackage $Root
    $form=[Windows.Forms.Form]@{Text='CopyQ Command Suite Setup';StartPosition='CenterScreen';Font=[Drawing.Font]::new('Segoe UI',10);BackColor=[Drawing.Color]::White}
    $form.AutoScaleDimensions=[Drawing.SizeF]::new(96,96);$form.AutoScaleMode='Dpi'
    $form.ClientSize=[Drawing.Size]::new(1160,780);$form.MinimumSize=[Drawing.Size]::new(900,560)
    $layout=[Windows.Forms.TableLayoutPanel]@{Dock='Fill';ColumnCount=1;RowCount=2}
    [void]$layout.RowStyles.Add([Windows.Forms.RowStyle]::new('AutoSize'));[void]$layout.RowStyles.Add([Windows.Forms.RowStyle]::new('Percent',100))
    $form.Controls.Add($layout)

    # Top: where things stand, and the button that finds out more.
    $top=[Windows.Forms.TableLayoutPanel]@{Dock='Fill';AutoSize=$true;ColumnCount=2;Padding=[Windows.Forms.Padding]::new(18,14,18,12);BackColor=[Drawing.Color]::FromArgb(243,247,252)}
    [void]$top.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Percent',100));[void]$top.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('AutoSize'))
    $title=[Windows.Forms.Label]@{Name='title';AutoSize=$true;Dock='Fill';UseMnemonic=$false;Font=[Drawing.Font]::new('Segoe UI Semibold',17)}
    $text=[Windows.Forms.Label]@{Name='text';AutoSize=$true;Dock='Fill';UseMnemonic=$false;Margin=[Windows.Forms.Padding]::new(3,4,3,0)}
    $newButton={param([string] $Name,[string] $Label) [Windows.Forms.Button]@{Name=$Name;Text=$Label;AutoSize=$true;Padding=[Windows.Forms.Padding]::new(10,4,10,4);FlatStyle='System'}}
    $check=& $newButton 'checkButton' 'Check for updates';$check.Anchor='Top,Right'
    $top.Controls.Add($title,0,0);$top.Controls.Add($check,1,0);$top.Controls.Add($text,0,1);$top.SetColumnSpan($text,2)
    $layout.Controls.Add($top,0,0)

    # Below: the commands, and what to do with them. Locked while Setup works.
    $body=[Windows.Forms.TableLayoutPanel]@{Dock='Fill';ColumnCount=1;RowCount=3;Margin=[Windows.Forms.Padding]::new(0);Padding=[Windows.Forms.Padding]::new(14,6,14,10)}
    foreach ($style in @('AutoSize',0),@('Percent',100),@('AutoSize',0)) {[void]$body.RowStyles.Add([Windows.Forms.RowStyle]::new($style[0],$style[1]))}
    $layout.Controls.Add($body,0,1)
    $sortBar=[Windows.Forms.FlowLayoutPanel]@{Dock='Fill';AutoSize=$true;WrapContents=$false;Margin=[Windows.Forms.Padding]::new(0)}
    $sortLabel=[Windows.Forms.Label]@{Text='Sort by';AutoSize=$true;Margin=[Windows.Forms.Padding]::new(0,7,3,3)}
    $sort=[Windows.Forms.ComboBox]@{Name='sortBox';DropDownStyle='DropDownList';Width=210;AccessibleName='Sort by';Anchor='Left'}
    $sort.Items.AddRange(@('Updates first','Last updated, newest first','Name'));$sort.SelectedIndex=0
    $sortBar.Controls.AddRange(@($sortLabel,$sort));$body.Controls.Add($sortBar,0,0)

    $grid=[Windows.Forms.DataGridView]@{Name='commands';AccessibleName='Commands';Dock='Fill';AllowUserToAddRows=$false;AllowUserToDeleteRows=$false;AllowUserToResizeRows=$false
        RowHeadersVisible=$false;AutoSizeColumnsMode='Fill';AutoSizeRowsMode='AllCells';SelectionMode='FullRowSelect';MultiSelect=$false;BackgroundColor=[Drawing.Color]::White
        BorderStyle='None';CellBorderStyle='SingleHorizontal';GridColor=[Drawing.Color]::FromArgb(226,226,226);EnableHeadersVisualStyles=$false;ColumnHeadersBorderStyle='Single';ColumnHeadersHeightSizeMode='AutoSize'}
    $grid.ColumnHeadersDefaultCellStyle.BackColor=[Drawing.Color]::FromArgb(240,240,240);$grid.ColumnHeadersDefaultCellStyle.SelectionBackColor=[Drawing.Color]::FromArgb(240,240,240)
    $grid.ColumnHeadersDefaultCellStyle.Padding=[Windows.Forms.Padding]::new(2,5,2,5)
    $grid.DefaultCellStyle.Padding=[Windows.Forms.Padding]::new(2,5,2,5);$grid.DefaultCellStyle.WrapMode='True'
    $grid.DefaultCellStyle.SelectionBackColor=[Drawing.Color]::FromArgb(222,235,250);$grid.DefaultCellStyle.SelectionForeColor=[Drawing.Color]::Black
    foreach ($spec in @('Pick','',26),@('Command','Command',130),@('Description','What it does',195),@('Use','How to use it',105),@('Local','Shortcut in CopyQ',80),@('Global','Shortcut anywhere',80),@('Status','Status',110),@('Updated','Last updated',95)) {
        $column=if ($spec[0] -eq 'Pick') {[Windows.Forms.DataGridViewCheckBoxColumn]::new()} else {[Windows.Forms.DataGridViewTextBoxColumn]::new()}
        $column.Name=$spec[0];$column.HeaderText=$spec[1];$column.FillWeight=$spec[2];$column.ReadOnly=$spec[0] -notin 'Pick','Local','Global'
        $column.SortMode=if ($spec[0] -in 'Command','Status','Updated') {'Automatic'} else {'NotSortable'}
        $column.Visible=$spec[0] -notin 'Local','Global'
        [void]$grid.Columns.Add($column)
    }
    $grid.Columns['Pick'].ToolTipText='Tick the commands to install or update'
    $grid.Columns['Updated'].DefaultCellStyle.Format='d MMM yyyy, HH:mm';$grid.Columns['Updated'].DefaultCellStyle.FormatProvider=[cultureinfo]::InvariantCulture
    $grid.Columns['Updated'].ToolTipText='When the command itself last changed, in your time zone'
    $body.Controls.Add($grid,0,1)

    $bottom=[Windows.Forms.TableLayoutPanel]@{Dock='Fill';AutoSize=$true;ColumnCount=3;Margin=[Windows.Forms.Padding]::new(0,8,0,0)}
    foreach ($style in @('AutoSize',0),@('Percent',100),@('AutoSize',0)) {[void]$bottom.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new($style[0],$style[1]))}
    $more=& $newButton 'moreButton' 'More';$clear=& $newButton 'clearButton' 'Untick all';$clear.Anchor='Left'
    $apply=& $newButton 'applyButton' 'Update all';$apply.FlatStyle='Flat';$apply.FlatAppearance.BorderSize=0;$apply.ForeColor=[Drawing.Color]::White;$apply.Font=[Drawing.Font]::new('Segoe UI Semibold',11);$apply.Padding=[Windows.Forms.Padding]::new(16,5,16,5)
    $bottom.Controls.Add($more,0,0);$bottom.Controls.Add($clear,1,0);$bottom.Controls.Add($apply,2,0);$body.Controls.Add($bottom,0,2)

    $script:ui=@{Form=$form;Grid=$grid;Title=$title;Text=$text;Controls=$body;CheckButton=$check;ApplyButton=$apply;ClearButton=$clear;SortBox=$sort;Menu=@{};Bold=[Drawing.Font]::new($form.Font,'Bold')
        Package=$package;Context=$null;Online=$(if ($JustUpdated) {'newest'});LastProfile=$null;LastDone='';NeedsRestart=$false;Details='';Busy=$false;Loading=$true;Restart=$false;NotRunning=$false}

    $menu=[Windows.Forms.ContextMenuStrip]::new()
    foreach ($entry in @(
        @('essentials','Tick the essentials',{Invoke-CopyQStep {Set-CopyQTicks {param($r,$s) $s.Id -in $script:Essentials}}}),
        @('shortcuts','Change shortcuts',{Invoke-CopyQStep {
            Show-CopyQShortcuts (-not $script:ui.Menu['shortcuts'].Checked)
            if ($script:ui.Menu['shortcuts'].Checked) {Show-CopyQMessage (New-CopyQMessage 'Change shortcuts' @('Click a shortcut in the list and type a new one, such as Ctrl+Shift+T. Empty means no shortcut. Put a semicolon between several.','The command is ticked for you. Then press the blue button.'))} else {Show-CopyQOverview}}}),
        @('undo','Undo the last installation...',{Invoke-CopyQStep {Undo-CopyQLast}}),
        @('recheck','Check the last installation again',{Invoke-CopyQStep {Test-CopyQLast}}),
        $null,
        @('save','Save my choices...',{Invoke-CopyQStep {Export-CopyQChoice}}),
        @('load','Load saved choices...',{Invoke-CopyQStep {$path=Select-CopyQFile ([Windows.Forms.OpenFileDialog]::new());if ($path) {Import-CopyQChoice $path}}}),
        $null,
        @('help','Help',{Invoke-CopyQStep {Open-CopyQPage '/blob/main/docs/SETUP.md'}}),
        @('changes','What changed',{Invoke-CopyQStep {Open-CopyQPage '/blob/main/CHANGELOG.md'}}),
        @('details','Technical details',{Show-CopyQDetails}))) {
        if ($null -eq $entry) {[void]$menu.Items.Add([Windows.Forms.ToolStripSeparator]::new());continue}
        $item=[Windows.Forms.ToolStripMenuItem]@{Text=$entry[1]};$item.Add_Click($entry[2]);[void]$menu.Items.Add($item);$script:ui.Menu[$entry[0]]=$item
    }
    $more.ContextMenuStrip=$menu
    $more.Add_Click({param($sender) $sender.ContextMenuStrip.Show($sender,[Drawing.Point]::new(0,0),[Windows.Forms.ToolStripDropDownDirection]::AboveRight)})
    $check.Add_Click({Invoke-CopyQStep {Start-CopyQUpdateCheck}})
    $apply.Add_Click({Invoke-CopyQStep {if ($script:ui.NotRunning) {Open-CopyQ} else {Start-CopyQChange}}})
    $clear.Add_Click({Invoke-CopyQStep {Set-CopyQTicks {$false}}})
    $sort.Add_SelectedIndexChanged({Sort-CopyQRows})
    $grid.Add_SortCompare({param($sender,$event)
        $rows=$sender.Rows[$event.RowIndex1],$sender.Rows[$event.RowIndex2]
        $rank={param($row) @{update=0;retired=0;current=1;none=2;unknown=3}[$row.Tag.Kind]}
        $date={param($row) $value=$row.Cells['Updated'].Value;if ($value) {$value} else {[datetime]::MinValue}}
        $first=switch ($event.Column.Name) {'Status' {(& $rank $rows[0]).CompareTo((& $rank $rows[1]))} 'Updated' {(& $date $rows[0]).CompareTo((& $date $rows[1]))} default {0}}
        # Equal rows stay in reading order, whichever way the column is sorted.
        $turn=if ($sender.SortOrder -eq 'Descending') {-1} else {1}
        if ($first -eq 0 -and $event.Column.Name -eq 'Status') {$first=$turn*(& $date $rows[1]).CompareTo((& $date $rows[0]))}
        if ($first -eq 0) {$first=[string]::Compare($rows[0].Cells['Command'].Value,$rows[1].Cells['Command'].Value,[StringComparison]::OrdinalIgnoreCase);if ($event.Column.Name -ne 'Command') {$first*=$turn}}
        $event.SortResult=$first;$event.Handled=$true
    })
    # After a click on a column heading, the box above must not claim another order.
    $grid.Add_Sorted({param($sender)
        $order="$($sender.SortedColumn.Name) $($sender.SortOrder)"
        $script:ui.SortBox.SelectedIndex=[array]::IndexOf(@('Status Ascending','Updated Descending','Command Ascending'),$order)
    })
    $grid.Add_CurrentCellDirtyStateChanged({param($sender) if ($sender.IsCurrentCellDirty -and $sender.CurrentCell.OwningColumn.Name -eq 'Pick') {[void]$sender.CommitEdit([Windows.Forms.DataGridViewDataErrorContexts]::Commit)}})
    $grid.Add_CellValueChanged({param($sender,$event)
        if ($script:ui.Loading -or $event.RowIndex -lt 0) {return}
        $cell=$sender.Rows[$event.RowIndex].Cells[$event.ColumnIndex]
        if ($cell.OwningColumn.Name -in 'Local','Global' -and [string]$cell.Value -cne [string]$cell.Tag) {$cell.OwningRow.Cells['Pick'].Value=$true}
        if ($cell.OwningColumn.Name -in 'Pick','Local','Global') {Update-CopyQButtons}
    })
    $form.Add_FormClosing({param($sender,$event) if ($script:ui.Busy) {$event.Cancel=$true}})
    $form.Add_Shown({Invoke-CopyQStep {Update-CopyQRows;Show-CopyQOverview}})

    foreach ($entry in $package.Catalog) {[void](Add-CopyQRow $entry.id $entry.name $script:Descriptions[$entry.id] $entry.updated $entry.ini)}
    Sort-CopyQRows
    $script:ui.Loading=$false
    Show-CopyQMessage (New-CopyQMessage 'Looking at your commands...' @('Asking CopyQ which ones you have.'))
    Update-CopyQButtons
    $script:ui
}
#endregion

Export-ModuleMember -Function New-CopyQSetupWindow
