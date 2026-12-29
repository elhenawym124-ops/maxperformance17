# Opens the cash drawer wired to a receipt printer: ESC p, sent past the driver.
# Drawers are wired to pin 2 or to pin 5, so both get the pulse: the one with nothing on it does nothing.
# The printer and job names come from the environment, never from the command line.
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class RawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct DocInfo { public string Name; public string Output; public string Type; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool OpenPrinter(string name, out IntPtr printer, IntPtr defaults);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern int StartDocPrinter(IntPtr printer, int level, ref DocInfo info);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr printer);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr printer, byte[] bytes, int count, out int written);
  [DllImport("winspool.drv")] static extern bool EndPagePrinter(IntPtr printer);
  [DllImport("winspool.drv")] static extern bool EndDocPrinter(IntPtr printer);
  [DllImport("winspool.drv")] static extern bool ClosePrinter(IntPtr printer);

  public static void Send(string name, string job, byte[] bytes) {
    IntPtr printer;
    if (!OpenPrinter(name, out printer, IntPtr.Zero)) throw new Win32Exception();
    try {
      var info = new DocInfo { Name = job, Type = "RAW" };
      if (StartDocPrinter(printer, 1, ref info) == 0) throw new Win32Exception();
      int written = 0;
      bool sent = StartPagePrinter(printer) && WritePrinter(printer, bytes, bytes.Length, out written);
      int error = Marshal.GetLastWin32Error();
      EndPagePrinter(printer);
      EndDocPrinter(printer);
      if (!sent || written != bytes.Length) throw new Win32Exception(error);
    } finally { ClosePrinter(printer); }
  }
}
'@
[RawPrinter]::Send($env:MAXP_PRINTER, $env:MAXP_JOB, [byte[]](27, 112, 0, 25, 250, 27, 112, 1, 25, 250))
