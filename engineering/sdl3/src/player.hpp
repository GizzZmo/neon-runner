#pragma once

#include <cstdint>

// Shared feel constants with the browser prototype (pixels, seconds).
// SDL's Y axis is positive down, matching this module.

struct PlayerInput {
  float move = 0.f; // -1 left, +1 right
  bool jump_pressed = false;
  bool jump_held = false;
  bool jump_released = false;
  bool down = false;
};

enum class Form : std::uint8_t { Base, Overclock };
enum class Weapon : std::uint8_t { None, Plasma, Ricochet, Smart };

struct Player {
  float x = 64.f;
  float y = 400.f;
  float vx = 0.f;
  float vy = 0.f;
  int facing = 1;
  bool grounded = false;
  float coyote = 0.f;
  float jump_buffer = 0.f;
  bool cut_queued = false;
  Form form = Form::Base;
  bool skate = false;
  Weapon weapon = Weapon::None;
  float battery = 100.f;
  float floor_y = 0.f;
};

// tile: 0 empty, 1 solid. Returns true if the sample is solid.
using TileAt = bool (*)(int tx, int ty, void* user);

void player_step(Player& player, const PlayerInput& input, float dt, TileAt tile_at, void* user, int tile);
