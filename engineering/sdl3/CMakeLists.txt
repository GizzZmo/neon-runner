cmake_minimum_required(VERSION 3.25)
project(neon_overclock LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(SDL3 CONFIG REQUIRED)

add_executable(neon_overclock
  src/main.cpp
  src/player.cpp
)

target_include_directories(neon_overclock PRIVATE src)
target_link_libraries(neon_overclock PRIVATE SDL3::SDL3)

if (WIN32)
  set_target_properties(neon_overclock PROPERTIES WIN32_EXECUTABLE ON)
endif()
