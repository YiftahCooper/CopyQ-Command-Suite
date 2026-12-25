#Requires -Version 7.2
$ErrorActionPreference = 'Stop'

# Starts the throwaway CopyQ that the build and the tests use. Its windows and
# messages open on a separate Windows desktop, so nobody working on the PC sees
# them, and it does not collect what they copy meanwhile.
if (-not ('CopyQIsolated.Desktop' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
namespace CopyQIsolated {
    public static class Desktop {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct StartupInfo {
            public int Size; public string Reserved; public string DesktopName; public string Title;
            public int X, Y, XSize, YSize, XCountChars, YCountChars, FillAttribute, Flags;
            public short ShowWindow, Reserved2Size; public IntPtr Reserved2, StdInput, StdOutput, StdError;
        }
        [StructLayout(LayoutKind.Sequential)]
        struct ProcessInformation { public IntPtr Process, Thread; public int ProcessId, ThreadId; }
        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern IntPtr CreateDesktopW(string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr security);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool CreateProcessW(string application, StringBuilder commandLine, IntPtr process, IntPtr thread, bool inherit, uint flags, IntPtr environment, string directory, ref StartupInfo startup, out ProcessInformation information);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        static IntPtr desktop = IntPtr.Zero; // Lives as long as this process.
        const string Name = "CopyQIsolated";
        public static Process Start(string application, string arguments) {
            if (desktop == IntPtr.Zero) desktop = CreateDesktopW(Name, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
            if (desktop == IntPtr.Zero) throw new Win32Exception();
            var startup = new StartupInfo { DesktopName = Name }; startup.Size = Marshal.SizeOf(startup);
            ProcessInformation information;
            if (!CreateProcessW(application, new StringBuilder("\"" + application + "\" " + arguments), IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, null, ref startup, out information)) throw new Win32Exception();
            try { var process = Process.GetProcessById(information.ProcessId); var keep = process.SafeHandle; return process; }
            finally { CloseHandle(information.Thread); CloseHandle(information.Process); }
        }
    }
}
'@
}

# The caller sets COPYQ_SETTINGS_PATH and COPYQ_ITEM_DATA_PATH to its own folder.
function Start-IsolatedCopyQServer {
    param([Parameter(Mandatory)][string] $Executable, [Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]+$')][string] $Session)

    if (-not $env:COPYQ_SETTINGS_PATH -or -not $env:COPYQ_ITEM_DATA_PATH) { throw 'ISOLATED_PATHS_REQUIRED' }
    $settings = Join-Path $env:COPYQ_SETTINGS_PATH "copyq-$Session/copyq-$Session.ini"
    if (-not (Test-Path -LiteralPath $settings)) {
        [void] [IO.Directory]::CreateDirectory((Split-Path -Parent $settings))
        [IO.File]::WriteAllText($settings, "[Options]`nnative_notifications=false`ncheck_clipboard=false`n")
    }
    [CopyQIsolated.Desktop]::Start($Executable, "-s $Session")
}

Export-ModuleMember -Function Start-IsolatedCopyQServer
