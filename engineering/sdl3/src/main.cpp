#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>

#include "player.hpp"

#include <array>
#include <cstdint>
#include <cstdio>

namespace {

constexpr int kTile = 32;
constexpr int kCols = 40;
constexpr int kRows = 18;
constexpr int kWinW = 960;
constexpr int kWinH = 540;

std::array<std::uint8_t, kCols * kRows> g_tiles{};

bool tile_at(int tx, int ty, void*) {
  if (tx < 0 || tx >= kCols) return true;
  if (ty < 0 || ty >= kRows) return false;
  return g_tiles[static_cast<std::size_t>(ty * kCols + tx)] == 1;
}

void build_street() {
  g_tiles.fill(0);
  for (int x = 0; x < kCols; ++x) {
    if (x >= 18 && x <= 20) continue;  // one-tile-plus gap for the skate
    for (int y = 15; y < kRows; ++y) g_tiles[static_cast<std::size_t>(y * kCols + x)] = 1;
  }
}

}  // namespace

int main(int argc, char** argv) {
  (void)argc;
  (void)argv;
  if (!SDL_Init(SDL_INIT_VIDEO)) {
    SDL_Log("SDL_Init failed: %s", SDL_GetError());
    return 1;
  }

  SDL_Window* window = SDL_CreateWindow("NEON OVERCLOCK", kWinW, kWinH, SDL_WINDOW_RESIZABLE);
  if (!window) {
    SDL_Log("window failed: %s", SDL_GetError());
    return 1;
  }
  SDL_Renderer* renderer = SDL_CreateRenderer(window, nullptr);
  if (!renderer) {
    SDL_Log("renderer failed: %s", SDL_GetError());
    return 1;
  }

  build_street();
  Player player;
  player.x = 64.f;
  player.y = 15.f * kTile - 30.f;
  player.floor_y = player.y + 30.f;

  bool jump_was = false;
  bool running = true;
  Uint64 last = SDL_GetTicks();
  float acc = 0.f;

  while (running) {
    SDL_Event event;
    while (SDL_PollEvent(&event)) {
      if (event.type == SDL_EVENT_QUIT) running = false;
      if (event.type == SDL_EVENT_KEY_DOWN && event.key.scancode == SDL_SCANCODE_ESCAPE) running = false;
    }

    const bool* keys = SDL_GetKeyboardState(nullptr);
    PlayerInput input;
    if (keys[SDL_SCANCODE_A] || keys[SDL_SCANCODE_LEFT]) input.move -= 1.f;
    if (keys[SDL_SCANCODE_D] || keys[SDL_SCANCODE_RIGHT]) input.move += 1.f;
    input.down = keys[SDL_SCANCODE_S] || keys[SDL_SCANCODE_DOWN];
    const bool jump_now = keys[SDL_SCANCODE_SPACE] || keys[SDL_SCANCODE_W] || keys[SDL_SCANCODE_UP];
    input.jump_held = jump_now;
    input.jump_pressed = jump_now && !jump_was;
    input.jump_released = !jump_now && jump_was;
    jump_was = jump_now;

    // Digit 1/2/3 toggle the state machine so the skeleton is demonstrable.
    if (keys[SDL_SCANCODE_1]) player.form = Form::Base;
    if (keys[SDL_SCANCODE_2]) player.form = Form::Overclock;
    static bool skate_was = false;
    if (keys[SDL_SCANCODE_3] && !skate_was) player.skate = !player.skate;
    skate_was = keys[SDL_SCANCODE_3];

    const Uint64 now = SDL_GetTicks();
    float frame = static_cast<float>(now - last) / 1000.f;
    last = now;
    if (frame > 0.05f) frame = 0.05f;
    acc += frame;
    int guard = 0;
    while (acc >= 1.f / 120.f && guard < 8) {
      player_step(player, input, 1.f / 120.f, tile_at, nullptr, kTile);
      // Edge-trigger only on the first physics step of this frame.
      input.jump_pressed = false;
      input.jump_released = false;
      acc -= 1.f / 120.f;
      ++guard;
    }

    SDL_SetRenderDrawColor(renderer, 7, 6, 13, 255);
    SDL_RenderClear(renderer);

    const float cam = player.x - 200.f;
    SDL_SetRenderDrawColor(renderer, 20, 18, 32, 255);
    for (int ty = 0; ty < kRows; ++ty) {
      for (int tx = 0; tx < kCols; ++tx) {
        if (!tile_at(tx, ty, nullptr)) continue;
        SDL_FRect rect{tx * kTile - cam, static_cast<float>(ty * kTile), static_cast<float>(kTile - 1), static_cast<float>(kTile - 1)};
        SDL_RenderFillRect(renderer, &rect);
      }
    }

    const bool overclock = player.form == Form::Overclock;
    SDL_SetRenderDrawColor(renderer, overclock ? 255 : 62, overclock ? 43 : 240, overclock ? 214 : 255, 255);
    SDL_FRect body{player.x - cam, player.y - (player.skate ? 6.f : 0.f), 18.f, 30.f};
    SDL_RenderFillRect(renderer, &body);
    if (player.skate) {
      SDL_SetRenderDrawColor(renderer, 62, 240, 255, 255);
      SDL_FRect board{player.x - cam - 6.f, player.y + 28.f, 30.f, 4.f};
      SDL_RenderFillRect(renderer, &board);
    }

    SDL_RenderPresent(renderer);
  }

  SDL_DestroyRenderer(renderer);
  SDL_DestroyWindow(window);
  SDL_Quit();
  return 0;
}
