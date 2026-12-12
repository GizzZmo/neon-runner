using Godot;

namespace NeonOverclock;

/// <summary>
/// Kira — Godot 4 C# player controller.
/// Drop onto a CharacterBody2D (18×30 collision). Y is positive down.
/// States: Base Runner, Overclock, Hover-Skate (skate stacks on either form).
/// Feel: 100ms coyote, 120ms jump buffer, variable jump, asymmetric gravity, corner correction.
/// </summary>
public partial class PlayerController : CharacterBody2D
{
    public enum FormKind { Base, Overclock }
    public enum WeaponKind { None, Plasma, Ricochet, Smart }

    [Export] public float RunAccel = 1850f;
    [Export] public float AirAccel = 1150f;
    [Export] public float RunMax = 196f;
    [Export] public float SkateBonus = 1.35f;
    [Export] public float GroundFriction = 1550f;
    [Export] public float SkateFriction = 380f;
    [Export] public float GravityRise = 1450f;
    [Export] public float GravityFall = 2850f;
    [Export] public float GravityApex = 780f;
    [Export] public float ApexBand = 78f;
    [Export] public float JumpSpeed = 552f;
    [Export] public float OverclockJump = 1.08f;
    [Export] public float SkateJump = 1.1f;
    [Export] public float JumpCut = 0.48f;
    [Export] public float Terminal = 700f;
    [Export] public float CoyoteTime = 0.10f;
    [Export] public float JumpBufferTime = 0.12f;
    [Export] public int CornerNudge = 10;
    [Export] public float BatterySeconds = 58f;

    public FormKind Form { get; private set; } = FormKind.Base;
    public WeaponKind Weapon { get; private set; } = WeaponKind.None;
    public bool HoverSkate { get; private set; }
    public float Battery { get; private set; } = 100f;
    public bool Grounded { get; private set; }
    public int Facing { get; private set; } = 1;

    private float _coyote;
    private float _jumpBuffer;
    private bool _cutQueued;
    private bool _wasJumpHeld;
    private float _floorY;

    public override void _PhysicsProcess(double delta)
    {
        var dt = (float)delta;
        var jumpHeld = Input.IsActionPressed("jump");
        var jumpJust = Input.IsActionJustPressed("jump");
        var jumpReleased = _wasJumpHeld && !jumpHeld;
        _wasJumpHeld = jumpHeld;
        if (jumpJust) _jumpBuffer = JumpBufferTime;
        else _jumpBuffer = Mathf.Max(0f, _jumpBuffer - dt);

        if (jumpReleased)
        {
            if (Velocity.Y < 0f) Velocity = new Vector2(Velocity.X, Velocity.Y * JumpCut);
            else _cutQueued = true;
        }

        var move = Input.GetAxis("move_left", "move_right");
        if (move != 0f) Facing = move < 0f ? -1 : 1;
        var max = HoverSkate ? RunMax * SkateBonus : RunMax;
        var brake = HoverSkate && Input.IsActionPressed("down") && move == 0f;
        var vx = Velocity.X;
        if (move != 0f)
        {
            var reversing = vx != 0f && Mathf.Sign(vx) != Mathf.Sign(move);
            var accel = (IsOnFloor() ? RunAccel : AirAccel) * (reversing ? 2.15f : 1f);
            vx = Mathf.MoveToward(vx, move * max, accel * dt);
        }
        else if (IsOnFloor())
        {
            var friction = HoverSkate ? (brake ? SkateFriction * 6f : SkateFriction) : GroundFriction;
            vx = Mathf.MoveToward(vx, 0f, friction * dt);
        }

        var vy = Velocity.Y;
        var gravity = vy < 0f ? GravityRise : GravityFall;
        if (Mathf.Abs(vy) < ApexBand) gravity = GravityApex;
        vy = Mathf.Min(Terminal, vy + gravity * dt);
        Velocity = new Vector2(vx, vy);

        if (vy < 0f) ApplyCornerCorrection(dt);
        MoveAndSlide();
        Grounded = IsOnFloor();
        if (Grounded)
        {
            _coyote = CoyoteTime;
            _floorY = GlobalPosition.Y;
            if (HoverSkate) TryGlideGap();
        }
        else _coyote = Mathf.Max(0f, _coyote - dt);

        if (_jumpBuffer > 0f && (Grounded || _coyote > 0f))
        {
            if (Input.IsActionPressed("down") && !HasSolidUnderFeet())
            {
                GlobalPosition += new Vector2(0f, 2f);
                Velocity = new Vector2(Velocity.X, 40f);
                _coyote = 0f;
            }
            else
            {
                var jump = JumpSpeed;
                if (Form == FormKind.Overclock) jump *= OverclockJump;
                if (HoverSkate && Mathf.Abs(Velocity.X) > max * 0.5f) jump *= SkateJump;
                if (_cutQueued || !jumpHeld) jump *= JumpCut;
                Velocity = new Vector2(Velocity.X, -jump);
                _coyote = 0f;
                Grounded = false;
            }
            _jumpBuffer = 0f;
            _cutQueued = false;
        }
        if (_jumpBuffer <= 0f) _cutQueued = false;

        Battery = Mathf.Max(0f, Battery - (100f / BatterySeconds) * dt);
    }

    public void ApplyOverclockChip()
    {
        if (Form == FormKind.Overclock) Battery = Mathf.Min(100f, Battery + 25f);
        else Form = FormKind.Overclock;
    }

    public void MountHoverSkate() => HoverSkate = true;

    public void SetWeapon(WeaponKind tier)
    {
        if (tier > Weapon) Weapon = tier;
    }

    /// <summary>
    /// Base hit reboots the courier. Overclock reverts with 1.5s i-frames.
    /// Hover-skate absorbs the hit first and does not strip Overclock.
    /// </summary>
    public string TakeHit()
    {
        if (HoverSkate)
        {
            HoverSkate = false;
            return "skate";
        }
        if (Form == FormKind.Overclock)
        {
            Form = FormKind.Base;
            return "overclock";
        }
        return "reboot";
    }

    private void ApplyCornerCorrection(float dt)
    {
        var motion = new Vector2(0f, Velocity.Y * dt);
        if (!TestMove(GlobalTransform, motion)) return;
        for (var n = 1; n <= CornerNudge; n++)
        {
            foreach (var dir in new[] { -1f, 1f })
            {
                var shifted = GlobalTransform;
                shifted.Origin += new Vector2(dir * n, 0f);
                if (!TestMove(shifted, motion))
                {
                    GlobalPosition += new Vector2(dir * n, 0f);
                    return;
                }
            }
        }
    }

    private void TryGlideGap()
    {
        var space = GetWorld2D().DirectSpaceState;
        var from = GlobalPosition + new Vector2(Facing * 20f, 8f);
        var to = from + new Vector2(Facing * 36f, 0f);
        var hit = space.IntersectRay(new PhysicsRayQueryParameters2D
        {
            From = to + new Vector2(0f, -4f),
            To = to + new Vector2(0f, 10f),
            CollisionMask = 1,
        });
        if (hit.Count > 0 && GlobalPosition.Y <= _floorY + 6f)
            Velocity = new Vector2(Velocity.X, 0f);
    }

    private bool HasSolidUnderFeet()
    {
        return TestMove(GlobalTransform, new Vector2(0f, 2f));
    }
}
