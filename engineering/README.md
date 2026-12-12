# NEON OVERCLOCK — native source kit

The playable build is the browser stage (Sector 1, Neon Slums). These folders are the Windows 11 drop requested alongside it. They share the same feel numbers: 120 Hz step, 100 ms coyote time, 120 ms jump buffer, variable jump, Overclock, Hover-Skate.

## Godot 4.7 C#

`godot/` is a C# project skeleton.

- Open the folder in Godot 4.7+ with the .NET SDK.
- `scripts/PlayerController.cs` is the state machine: Base / Overclock / Hover-Skate, coyote time, jump buffer, corner correction, battery drain, and the hit table (skate breaks first, then Overclock, then reboot).
- `stages/Kira.tscn` is a CharacterBody2D already wired to that script.
- Map actions `move_left`, `move_right`, `jump`, and `down` are listed in `project.godot` (A, D, Space, S).

## SDL3 (Windows 11)

`sdl3/` is a CMake skeleton that runs the same controller against a flat street and a one-tile gap.

```bat
vcpkg install sdl3
cmake -S sdl3 -B sdl3/build -DCMAKE_TOOLCHAIN_FILE=%VCPKG_ROOT%\scripts\buildsystems\vcpkg.cmake
cmake --build sdl3/build --config Release
```

Controls: A/D or arrows, Space/W jump, S brake, 1 base, 2 overclock, 3 toggle hover-skate, Esc quit.

Direct3D 12 / Vulkan comes from SDL3's renderer backend on Windows 11. Gameplay stays on a fixed 120 Hz accumulator so 60 Hz and 144 Hz monitors match.
