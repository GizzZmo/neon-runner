#include "player.hpp"

namespace {

constexpr float kRunAccel = 1850.f;
constexpr float kAirAccel = 1150.f;
constexpr float kRunMax = 196.f;
constexpr float kSkateBonus = 1.35f;
constexpr float kGroundFriction = 1550.f;
constexpr float kSkateFriction = 380.f;
constexpr float kGravityRise = 1450.f;
constexpr float kGravityFall = 2850.f;
constexpr float kGravityApex = 780.f;
constexpr float kApexBand = 78.f;
constexpr float kJumpV = -552.f;
constexpr float kOcJump = 1.08f;
constexpr float kSkateJump = 1.1f;
constexpr float kJumpCut = 0.48f;
constexpr float kTerminal = 700.f;
constexpr float kCoyote = 0.10f;
constexpr float kJumpBuffer = 0.12f;
constexpr float kW = 18.f;
constexpr float kH = 30.f;
constexpr float kBatterySeconds = 58.f;

float approach(float value, float target, float delta) {
  if (value < target) return value + delta > target ? target : value + delta;
  if (value > target) return value - delta < target ? target : value - delta;
  return value;
}

bool overlaps(float x, float y, TileAt tile_at, void* user, int tile) {
  const int x0 = static_cast<int>(x / tile);
  const int y0 = static_cast<int>(y / tile);
  const int x1 = static_cast<int>((x + kW - 0.001f) / tile);
  const int y1 = static_cast<int>((y + kH - 0.001f) / tile);
  for (int ty = y0; ty <= y1; ++ty) {
    for (int tx = x0; tx <= x1; ++tx) {
      if (tile_at(tx, ty, user)) return true;
    }
  }
  return false;
}

}  // namespace

void player_step(Player& p, const PlayerInput& input, float dt, TileAt tile_at, void* user, int tile) {
  if (input.jump_pressed) p.jump_buffer = kJumpBuffer;
  else p.jump_buffer = p.jump_buffer > dt ? p.jump_buffer - dt : 0.f;

  if (input.jump_released) {
    if (p.vy < 0.f) p.vy *= kJumpCut;
    else p.cut_queued = true;
  }

  if (input.move != 0.f) p.facing = input.move < 0.f ? -1 : 1;
  const float max_speed = p.skate ? kRunMax * kSkateBonus : kRunMax;
  if (input.move != 0.f) {
    const bool reversing = p.vx != 0.f && (p.vx > 0.f) != (input.move > 0.f);
    const float accel = (p.grounded ? kRunAccel : kAirAccel) * (reversing ? 2.15f : 1.f);
    p.vx = approach(p.vx, input.move * max_speed, accel * dt);
  } else if (p.grounded) {
    const float friction = p.skate && input.down ? kSkateFriction * 6.f : (p.skate ? kSkateFriction : kGroundFriction);
    p.vx = approach(p.vx, 0.f, friction * dt);
  }

  p.x += p.vx * dt;
  if (overlaps(p.x, p.y, tile_at, user, tile)) {
    const float dir = p.vx < 0.f ? -1.f : 1.f;
    for (int i = 0; i < 20 && overlaps(p.x, p.y, tile_at, user, tile); ++i) p.x -= dir;
    p.vx = 0.f;
  }

  float gravity = p.vy < 0.f ? kGravityRise : kGravityFall;
  if (p.vy > -kApexBand && p.vy < kApexBand) gravity = kGravityApex;
  p.vy = p.vy + gravity * dt > kTerminal ? kTerminal : p.vy + gravity * dt;

  p.grounded = false;
  p.y += p.vy * dt;
  if (p.vy < 0.f && overlaps(p.x, p.y, tile_at, user, tile)) {
    const float base = p.x;
    bool freed = false;
    for (int n = 1; n <= 10 && !freed; ++n) {
      for (const float sign : {-1.f, 1.f}) {
        p.x = base + sign * static_cast<float>(n);
        if (!overlaps(p.x, p.y, tile_at, user, tile)) {
          freed = true;
          break;
        }
      }
    }
    if (!freed) {
      p.x = base;
      for (int i = 0; i < 24 && overlaps(p.x, p.y, tile_at, user, tile); ++i) p.y += 1.f;
      p.vy = 0.f;
    }
  } else if (p.vy > 0.f && overlaps(p.x, p.y, tile_at, user, tile)) {
    for (int i = 0; i < 24 && overlaps(p.x, p.y, tile_at, user, tile); ++i) p.y -= 1.f;
    p.vy = 0.f;
    p.grounded = true;
    p.floor_y = p.y + kH;
    p.coyote = kCoyote;
  }

  if (!p.grounded) {
    p.coyote = p.coyote > dt ? p.coyote - dt : 0.f;
    if (p.skate && p.vy >= 0.f && (p.y + kH) - p.floor_y < 8.f) {
      const float ahead = p.facing > 0 ? p.x + kW + 32.f : p.x - 32.f;
      const int tx = static_cast<int>(ahead / tile);
      const int ty = static_cast<int>(p.floor_y / tile);
      if (tile_at(tx, ty, user)) {
        p.y = p.floor_y - kH;
        p.vy = 0.f;
        p.grounded = true;
        p.coyote = kCoyote;
      }
    }
  }

  if (p.jump_buffer > 0.f && (p.grounded || p.coyote > 0.f)) {
    float jump = kJumpV;
    if (p.form == Form::Overclock) jump *= kOcJump;
    if (p.skate && (p.vx > max_speed * 0.5f || p.vx < -max_speed * 0.5f)) jump *= kSkateJump;
    if (p.cut_queued || !input.jump_held) jump *= kJumpCut;
    p.vy = jump;
    p.y += p.vy * dt;
    p.grounded = false;
    p.coyote = 0.f;
    p.jump_buffer = 0.f;
    p.cut_queued = false;
  }
  if (p.jump_buffer <= 0.f) p.cut_queued = false;

  p.battery -= (100.f / kBatterySeconds) * dt;
  if (p.battery < 0.f) p.battery = 0.f;
}
