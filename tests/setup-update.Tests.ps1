$ErrorActionPreference='Stop'
Import-Module (Join-Path $PSScriptRoot '../modules/CopyQ.Setup.psm1') -Force

Describe 'Update list written by the build' {
    It 'gives a new date only to what changed' {
        $root=Join-Path $TestDrive 'package'
        foreach($folder in 'commands','manifest','modules','scripts'){Copy-Item -Recurse (Join-Path (Split-Path -Parent $PSScriptRoot) $folder) (Join-Path $root $folder) -Force}
        Copy-Item (Join-Path $PSScriptRoot '../CopyQ-Setup.cmd') $root
        $list=Join-Path $root 'manifest/updates.json'
        Update-CopyQSetupUpdateList $root
        $before=[IO.File]::ReadAllText($list)
        Update-CopyQSetupUpdateList $root ([datetime]'2030-01-02T03:04:05Z')
        [IO.File]::ReadAllText($list) | Should BeExactly $before
        [IO.File]::AppendAllText((Join-Path $root 'commands/individual/to-title-case.ini'),"`n; changed")
        Update-CopyQSetupUpdateList $root ([datetime]'2030-01-02T03:04:05Z')
        $after=[IO.File]::ReadAllText($list)
        [regex]::Matches($after,'"updated": "2030-01-02T03:04:05Z"').Count | Should Be 2
        ($after | ConvertFrom-Json).commands.'canonical.smart-title'.updated.Year | Should Be 2030
        $package=Get-CopyQSetupPackage $root
        $package.Digest | Should Be $package.Updates.digest
    }
}

Describe 'A package with Windows line endings' {
    It 'offers CopyQ the same commands as one without' {
        $root=Join-Path $TestDrive 'crlf'
        foreach($folder in 'commands','manifest','modules','scripts'){Copy-Item -Recurse (Join-Path (Split-Path -Parent $PSScriptRoot) $folder) (Join-Path $root $folder) -Force}
        Copy-Item (Join-Path $PSScriptRoot '../CopyQ-Setup.cmd') $root
        $file=Join-Path $root 'commands/individual/undo-delete.ini'
        $text=[IO.File]::ReadAllText($file) -replace "`r`n","`n"
        [IO.File]::WriteAllText($file,($text -replace "`n","`r`n"))
        ((Get-CopyQSetupPackage $root).Catalog | Where-Object id -eq 'canonical.undo-delete').ini | Should BeExactly $text
    }
}

Describe 'Asking GitHub for a newer version' {
    BeforeAll {
        $script:package=Get-CopyQSetupPackage (Split-Path -Parent $PSScriptRoot)
        function Get-RemoteList([string] $Updated,[string] $Digest=('a'*64)) {
            $list=[IO.File]::ReadAllText((Join-Path $package.Root 'manifest/updates.json')) | ConvertFrom-Json -AsHashtable
            $list.updated=$Updated;$list.digest=$Digest
            $list.commands['canonical.smart-title'].digest='b'*64
            $list.commands['canonical.brand-new']=@{name='Brand New';updated=$Updated;digest='c'*64}
            $list | ConvertTo-Json -Depth 5
        }
    }
    It 'names what a newer version changes' {
        $found=Compare-CopyQSetupUpdate $package (Get-RemoteList '2099-01-01T00:00:00Z')
        $found.available | Should Be $true
        ($found.changed | Sort-Object) -join '; ' | Should Be 'Brand New; To Title Case'
        $found.updated.Year | Should Be 2099
    }
    It 'names the only change, for the window too' {
        $list=Get-RemoteList '2099-01-01T00:00:00Z' | ConvertFrom-Json -AsHashtable
        $list.commands.Remove('canonical.brand-new')
        $found=Compare-CopyQSetupUpdate $package ($list | ConvertTo-Json -Depth 5)
        ,$found.changed | Should BeOfType [array]
        $found.changed.Count | Should Be 1
    }
    It 'does not offer an older or identical version' {
        $older=Compare-CopyQSetupUpdate $package (Get-RemoteList '2020-01-01T00:00:00Z')
        $older.available | Should Be $false
        $older.changed.Count | Should Be 0
        (Compare-CopyQSetupUpdate $package (Get-RemoteList '2099-01-01T00:00:00Z' $package.Digest)).available | Should Be $false
    }
    It 'refuses an answer it cannot read' {
        foreach($text in '<html>','','{}','[]'){{Compare-CopyQSetupUpdate $package $text} | Should Throw 'UPDATE_LIST_INVALID'}
    }
    It 'fetches the list, and tells a missing list from no connection' {
        $port=Get-Random -Minimum 20000 -Maximum 60000
        $server=[Net.HttpListener]::new();$server.Prefixes.Add("http://localhost:$port/");$server.Start()
        $local=$package.PSObject.Copy();$local.Repository="http://localhost:$port/suite"
        $answer=@{Status=200;Text=(Get-RemoteList '2099-01-01T00:00:00Z');Path='';Pending=$server.GetContextAsync()}
        $serve={
            if(-not $answer.Pending.IsCompleted){return}
            $context=$answer.Pending.Result;$answer.Path=$context.Request.Url.AbsolutePath
            $bytes=[Text.Encoding]::UTF8.GetBytes($answer.Text);$context.Response.StatusCode=$answer.Status
            $context.Response.OutputStream.Write($bytes,0,$bytes.Length);$context.Response.Close();$answer.Pending=$server.GetContextAsync()
        }
        try{
            (Get-CopyQSetupUpdate $local $serve).available | Should Be $true
            $answer.Path | Should Be '/suite/main/manifest/updates.json'
            $answer.Status=404;{Get-CopyQSetupUpdate $local $serve} | Should Throw 'UPDATE_LIST_MISSING'
            $answer.Status=503;{Get-CopyQSetupUpdate $local $serve} | Should Throw 'UPDATE_CHECK_OFFLINE'
        }finally{$server.Close()}
        {Get-CopyQSetupUpdate $local} | Should Throw 'UPDATE_CHECK_OFFLINE'
    }
    It 'asks the public repository over HTTPS' {
        $package.Repository | Should Match '^https://github\.com/[\w-]+/[\w-]+$'
    }
}

Describe 'Getting the new version with Git' {
    BeforeAll {
        function Invoke-TestGit([string] $Folder,[string[]] $Arguments) {
            $output=& git.exe -C $Folder -c user.name=Test -c user.email=test@example.invalid -c core.autocrlf=false -c commit.gpgsign=false @Arguments 2>&1
            if($LASTEXITCODE){throw "git $Arguments`: $output"}
            $output
        }
    }
    BeforeEach {
        $script:work=Join-Path $TestDrive ([guid]::NewGuid().ToString('N'));$script:origin=Join-Path $work 'origin';$script:copy=Join-Path $work 'copy'
        [void](New-Item -ItemType Directory $origin)
        Invoke-TestGit $origin @('init','-q','-b','main') | Out-Null
        [IO.File]::WriteAllText("$origin\file.txt",'old');Invoke-TestGit $origin @('add','.') | Out-Null;Invoke-TestGit $origin @('commit','-qm','one') | Out-Null
        Invoke-TestGit $work @('clone','-q',$origin,$copy) | Out-Null
        [IO.File]::WriteAllText("$origin\file.txt",'new');Invoke-TestGit $origin @('commit','-qam','two') | Out-Null
        $script:clone=[pscustomobject]@{Root=$copy;Repository=$origin}
    }
    It 'brings the folder up to date and keeps other files in it' {
        [IO.File]::WriteAllText("$copy\mine.txt",'mine')
        Update-CopyQSetupPackage $clone
        [IO.File]::ReadAllText("$copy\file.txt") | Should Be 'new'
        [IO.File]::ReadAllText("$copy\mine.txt") | Should Be 'mine'
    }
    It 'gets the version it checked for, also in a clone of somebody else''s fork' {
        Invoke-TestGit $work @('clone','-q',$copy,'fork') | Out-Null
        Invoke-TestGit $copy @('remote','set-url','origin',"$work\fork") | Out-Null
        Update-CopyQSetupPackage $clone
        [IO.File]::ReadAllText("$copy\file.txt") | Should Be 'new'
    }
    It 'leaves local changes and local commits alone' {
        [IO.File]::WriteAllText("$copy\file.txt",'edited')
        {Update-CopyQSetupPackage $clone} | Should Throw 'UPDATE_PULL_FAILED: '
        [IO.File]::ReadAllText("$copy\file.txt") | Should Be 'edited'
        Invoke-TestGit $copy @('commit','-qam','mine') | Out-Null
        $head=Invoke-TestGit $copy @('rev-parse','HEAD')
        {Update-CopyQSetupPackage $clone} | Should Throw 'UPDATE_PULL_FAILED: '
        Invoke-TestGit $copy @('rev-parse','HEAD') | Should Be $head
        Invoke-TestGit $copy @('status','--porcelain') | Should Be $null
    }
    It 'does not touch another branch, or a folder that is not a Git copy' {
        Invoke-TestGit $copy @('switch','-qc','other') | Out-Null
        {Update-CopyQSetupPackage $clone} | Should Throw 'not on the branch "main"'
        [IO.File]::ReadAllText("$copy\file.txt") | Should Be 'old'
        {Update-CopyQSetupPackage ([pscustomobject]@{Root=$work})} | Should Throw 'UPDATE_NOT_A_GIT_COPY'
    }
}
