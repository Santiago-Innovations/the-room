# Run in Git Bash:  sh build.sh   ->  LiteTask.exe
export MSYS_NO_PATHCONV=1
F='C:\Windows\Microsoft.NET\Framework64\v4.0.30319'; DN='C:/Program Files/dotnet'; SDK=$(ls -d "$DN"/sdk/*/Roslyn/bincore/csc.dll | tail -1)
"$DN/dotnet.exe" "$SDK" -nologo -noconfig -nostdlib+ -langversion:13 -unsafe -optimize+ -target:winexe -platform:x64 -win32icon:src/app.ico -win32manifest:src/app.manifest -nowarn:CS1701,CS1702,CS0649,CS0169,CS0436 $(for r in mscorlib System System.Core System.Drawing System.Windows.Forms System.Web.Extensions System.Runtime Microsoft.CSharp; do echo "-r:$F\\$r.dll"; done) -out:LiteTask.exe src/*.cs
