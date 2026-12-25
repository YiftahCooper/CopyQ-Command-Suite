$ErrorActionPreference = 'Stop'

Describe 'Public dependency and translation installation helpers' {
    BeforeAll {
        $script:RepoRoot = Split-Path -Parent $PSScriptRoot
        $script:DependencyScript = Join-Path $script:RepoRoot 'scripts\Test-Dependencies.ps1'
        $script:InstallScript = Join-Path $script:RepoRoot 'scripts\Install-CopyQTranslation.ps1'
    }

    BeforeEach {
        $script:PrivateRoot = Join-Path $env:TEMP ('copyq-public-helper-' + [guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $script:PrivateRoot | Out-Null
    }

    AfterEach {
        if (Test-Path -LiteralPath $script:PrivateRoot) {
            Remove-Item -LiteralPath $script:PrivateRoot -Recurse -Force
        }
    }

    It 'reports every optional dependency as structured read-only data' {
        Test-Path -LiteralPath $script:DependencyScript -PathType Leaf | Should Be $true
        $before = @(Get-ChildItem -LiteralPath $script:PrivateRoot -Recurse -Force).Count
        $json = & $script:DependencyScript `
            -LocalAppData $script:PrivateRoot `
            -AppData $script:PrivateRoot `
            -ProgramFiles $script:PrivateRoot `
            -AsJson
        $result = $json | ConvertFrom-Json
        foreach ($name in @('CopyQ', 'Marked', 'Python', 'Pygments', 'Tesseract', 'TesseractLanguages', 'PowerShell', 'Moonlander')) {
            ($result.PSObject.Properties.Name -contains $name) | Should Be $true
        }
        @(Get-ChildItem -LiteralPath $script:PrivateRoot -Recurse -Force).Count | Should Be $before
        $json | Should Not Match 'azure-key|Subscription-Key|Bearer '
    }

    It 'looks for Pygments and marked the way the commands do' {
        $saved=$env:PATH
        try{
            # py.exe without Pygments, python.exe with it: Highlight Code works.
            $fake=@{'py.exe'=1;'python.exe'=0}
            foreach($name in $fake.Keys){
                $source="public class P{public static int Main(){return $($fake[$name]);}}"
                & (Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe') /nologo "/out:$(Join-Path $script:PrivateRoot $name)" $(
                    $file=Join-Path $script:PrivateRoot ($name+'.cs');[IO.File]::WriteAllText($file,$source);$file) | Out-Null
            }
            # npm also creates marked.ps1 and marked, which CopyQ does not run.
            [IO.File]::WriteAllText((Join-Path $script:PrivateRoot 'marked.ps1'),'')
            $env:PATH=$script:PrivateRoot
            $check={& $script:DependencyScript -LocalAppData $script:PrivateRoot -AppData $script:PrivateRoot -ProgramFiles $script:PrivateRoot -AsJson | ConvertFrom-Json}
            $result=& $check
            $result.Pygments.Available | Should Be $true
            $result.Python.Path | Should Match 'python\.exe$'
            $result.Marked.Available | Should Be $false
            [IO.File]::WriteAllText((Join-Path $script:PrivateRoot 'marked.cmd'),'')
            (& $check).Marked.Available | Should Be $true
        }finally{$env:PATH=$saved}
    }
    It 'copies only the portable translation runtime when configuration is skipped' {
        Test-Path -LiteralPath $script:InstallScript -PathType Leaf | Should Be $true
        $destination = Join-Path $script:PrivateRoot 'translation'
        $result = & $script:InstallScript -DestinationRoot $destination -SkipConfiguration
        $result | Should BeExactly 'COPYQ_TRANSLATION_INSTALLED'
        @(Get-ChildItem -LiteralPath $destination -File).Name | Sort-Object | Should Be @(
            'CopyQ.Translation.psm1',
            'Invoke-CopyQAzureTranslation.ps1',
            'Set-CopyQAzureTranslator.ps1'
        )
    }
}
