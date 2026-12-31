# LiteTask, the pop-out monitor in The Room

`LiteTask.exe` in The Room is built from the files here. It is our own program, under the MIT License in this folder, and it runs on the .NET Framework that comes with Windows 10 and 11.

Build it on Windows with the .NET SDK installed (tested with SDK 9.0.318):

    sh build.sh

The Room starts it with `--data <folder>`. That folder holds its settings, and `room.json`, the short list of who is working that the Room writes while the window is open.
