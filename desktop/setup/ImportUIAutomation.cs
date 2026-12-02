using System;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

// Build-time interop definitions for Windows' native UI Automation client.
class ImportUIAutomation : ITypeLibImporterNotifySink
{
    [DllImport("oleaut32.dll",CharSet=CharSet.Unicode,PreserveSig=false)]
    static extern void LoadTypeLibEx(string path,int register,out ITypeLib library);
    public void ReportEvent(ImporterEventKind kind,int code,string message) { }
    public Assembly ResolveRef(object library) { throw new NotSupportedException("Unexpected type library dependency"); }
    static void Main(string[] args) {
        ITypeLib library;
        LoadTypeLibEx(System.IO.Path.Combine(Environment.SystemDirectory,"UIAutomationCore.dll"),2,out library);
        var assembly=new TypeLibConverter().ConvertTypeLibToAssembly(library,args[0],TypeLibImporterFlags.None,
            new ImportUIAutomation(),null,null,"KeyeAutomation",null);
        assembly.Save(System.IO.Path.GetFileName(args[0]));
    }
}
