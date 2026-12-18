/**
 * Pixel Pet v2 - Physics Engine & Mouse interaction
 */

const ENABLE_SOCCER_GOAL = true; // 커서 공 골대(미니 축구) 이스터에그 활성화 여부
const ENABLE_WALL_JUMP = false;  // 월 점프(Wall Jump) 활성화 여부

class PhysicsObject {
    constructor(el, x, y) {
        this.el = el;
        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.width = el.offsetWidth || 32;
        this.height = el.offsetHeight || 32;
        this.gravity = 0.6;
        this.friction = 0.98;
        this.bounce = 0.5;
        this.isGrounded = false;
        this.groundedCard = null;
        this.groundAngle = 0;
        this.groundScale = 1;
        this.isHangingSubtitle = false;
        this.hangSubtitleTimer = 0;
        this.hangSwingPhase = 0;
        this.stuckTimer = 0;
        this.lastX = x;
        this.lastY = y;
        this.jitterCount = 0;
        this.jitterTimer = 0;
        this.lastVx = 0;
        this._lastFrameTime = 0;
        this._dt = 1;  // normalized dt (1.0 = 60fps)
        this._dtSec = 1/60; // dt in seconds
        this.dropThroughTimer = 0;
        this.wallJumpLockTimer = 0;
        this.isWasdActive = false;
        this.isTiltActive = false;
        this._hasTiltSensor = false;
        this._lastTiltChangeTime = 0;
        this._lastTiltJumpTime = 0;
    }

    updateWasdState() {}
    updateTiltIdleState() {}
    applyWasdControls() {}
    updateSleepyReaction() {}

    update() {
        const dt = this._dt; // normalized: 1.0 at 60fps

        this.updateWasdState();
        this.updateTiltIdleState();

        // If hanging from subtitle, skip normal physics
        if (this.isHangingSubtitle) {
            this.updateSubtitleHang();
            this.applyPosition();
            return;
        }

        // If riding the ball, only do ball ride logic
        if (this.isRidingBall) {
            this.checkBallCollision();
            this.applyPosition();
            return;
        }

        // Soccer kick cooldown (seconds)
        if (this.soccerKickCooldown > 0) this.soccerKickCooldown = Math.max(0, this.soccerKickCooldown - this._dtSec);

        // Drop-through platform, wall-jump lock & subtitle re-grab cooldown timers (seconds)
        if (this.dropThroughTimer > 0) this.dropThroughTimer = Math.max(0, this.dropThroughTimer - this._dtSec);
        if (this.wallJumpLockTimer > 0) this.wallJumpLockTimer = Math.max(0, this.wallJumpLockTimer - this._dtSec);
        if (this.subtitleCooldown > 0) this.subtitleCooldown = Math.max(0, this.subtitleCooldown - this._dtSec);

        // Apply mobile tilt force
        if (this._tiltForce) {
            this.vx += this._tiltForce * dt;
        }

        // Apply PC WASD controls when active
        this.applyWasdControls();

        this.vy += this.gravity * dt;
        this.vx *= Math.pow(this.friction, dt);

        this.x += this.vx * dt;
        this.y += this.vy * dt;

        this.checkCollisions();
        this.checkSubtitleCollision();
        this.checkBallCollision();
        this.checkStuck();
        this.checkJitter();
        this.updateSleepyReaction();
        this.applyPosition();
    }

    checkStuck() {
        if (this.isRidingBall || this.isHangingSubtitle || this.isHanging || !this.isGrounded || this.isWasdActive || this.isTiltActive) {
            this.stuckTimer = 0;
            return;
        }

        const dist = Math.sqrt(Math.pow(this.x - this.lastX, 2) + Math.pow(this.y - this.lastY, 2));
        if (dist < 1) {
            this.stuckTimer += this._dtSec;
        } else {
            this.stuckTimer = 0;
            this.lastX = this.x;
            this.lastY = this.y;
        }

        // If stuck for 2 seconds
        if (this.stuckTimer > 2.0) {
            this.stuckTimer = 0;
            // Jump out!
            this.vy = -11 - Math.random() * 5;
            this.vx = (Math.random() - 0.5) * 14;
            this.isGrounded = false;
        }
    }

    checkJitter() {
        if (!this.isGrounded || Math.abs(this.vx) < 0.1 || this.isWasdActive || this.isTiltActive) {
            this.lastVx = this.vx;
            return;
        }

        // Check for direction change
        if ((this.lastVx > 0.1 && this.vx < -0.1) || (this.lastVx < -0.1 && this.vx > 0.1)) {
            this.jitterCount++;
            this.jitterTimer = 1.0; // 1 second window
        }
        this.lastVx = this.vx;

        if (this.jitterTimer > 0) {
            this.jitterTimer -= this._dtSec;
        } else {
            this.jitterCount = 0;
        }

        // Trigger faster (3 changes instead of 5)
        if (this.jitterCount > 3) {
            this.jitterCount = 0;
            this.jitterTimer = 0;
            
            if (Math.random() > 0.4) {
                // Dash
                this.vx = (Math.random() > 0.5 ? 1 : -1) * 8;
            } else {
                // Low escape jump
                this.vy = -7 - Math.random() * 3;
                this.vx = (Math.random() - 0.5) * 10;
                this.isGrounded = false;
            }
        }
    }

    checkBallCollision() {
        const ball = window.__cursorBall;

        // If riding the ball and mouse came back (ball stopped falling) → dismount
        if (this.isRidingBall && (!ball || !ball.isFalling)) {
            this.isRidingBall = false;
            this.isChasingBall = false;
            this.ballTrickState = null;
            this.vy = -6; // Small hop off
            this.vx = (Math.random() - 0.5) * 4;
            this.isGrounded = false;
            return;
        }

        if (!ball || !ball.isFalling) {
            this.isChasingBall = false;
            this.isRidingBall = false;
            this.ballTrickState = null;
            return;
        }

        // If already riding, stay on the ball
        if (this.isRidingBall) {
            this.updateBallRide(ball);
            return;
        }

        // Ball position is in viewport coords; convert pet to viewport
        const petScreenX = this.x - window.scrollX;
        const petScreenY = this.y - window.scrollY;
        const petCenterX = petScreenX + this.width / 2;
        const petCenterY = petScreenY + this.height / 2;

        const dx = ball.x - petCenterX;
        const dy = ball.y - petCenterY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const mountDist = ball.radius + this.height;

        // Close enough to interact with the ball
        if (dist < mountDist && this.isGrounded) {
            // Soccer mode: kick the ball on the ground instead of mounting
            if (this.isSoccerMode) {
                this.performSoccerKick(ball, dx);
                return;
            }

            // Higher soccer chance when mini soccer goal is enabled
            const soccerChance = ENABLE_SOCCER_GOAL ? 0.35 : 0.15;
            if (Math.random() < soccerChance) {
                this.isSoccerMode = true;
                this.soccerKickCount = 0;
                this.soccerMaxKicks = 3 + Math.floor(Math.random() * 4); // 3~6 kicks
                this.soccerKickCooldown = 0;
                this.performSoccerKick(ball, dx);
                return;
            }

            this.isRidingBall = true;
            this.isChasingBall = false;
            this.ballTrickTimer = 0;
            this.ballTrickState = 'balance';
            this.ballTrickPhase = 0;
            this.ballFacingDir = Math.random() > 0.5 ? 1 : -1;
            this.vy = 0;
            this.vx = 0;
            return;
        }

        // Chase behavior: run towards the ball (drop through footer/platform if ball is below)
        if (this.isGrounded) {
            this.isChasingBall = true;

            const viewportBottom = window.scrollY + window.innerHeight;
            const canDropDown = this.y + this.height < viewportBottom - 2;
            if (canDropDown && ((this.isOnFooter && dy > 28) || (Math.abs(dx) < 32 && dy > 45))) {
                this.dropThroughTimer = 0.35;
                this.y += 4;
                this.vy = 2.5;
                this.isGrounded = false;
                this.isOnFooter = false;
                return;
            }

            const chaseSpeed = 2.0;
            if (Math.abs(dx) > 5) {
                this.vx += (dx > 0 ? chaseSpeed : -chaseSpeed) * 0.15 * this._dt;
            }
        }
    }

    updateBallRide(ball) {
        const dt = this._dt;
        this.ballTrickTimer += this._dtSec;
        this.ballTrickPhase += 0.05 * dt;

        // Ball-walk: bear walks on ball, rolling it across the floor
        if (this.ballTrickState === 'ball-walk') {
            const walkSpeed = (this.ballWalkSpeed || 1.2) * (this.ballFacingDir || 1);
            // Push ball horizontally (dt-normalized for 60/120/144Hz parity)
            ball.applyImpulse(walkSpeed * 0.12 * dt, 0);

            // Position bear on top of ball
            this.x = ball.x - this.width / 2 + window.scrollX;
            this.y = ball.y - ball.radius - this.height + window.scrollY;

            // Slight up-down bob from walking
            const walkBob = Math.sin(this.ballTrickPhase * 6) * 1.5;
            this.y += walkBob;

            // Freeze physics while riding
            this.vx = 0;
            this.vy = 0;
            this.isGrounded = false;

            // Reverse direction when hitting viewport edges (match artistic.js clientWidth)
            const viewportW = document.documentElement.clientWidth;
            if (ball.x < ball.radius + 30 && this.ballFacingDir < 0) {
                this.ballFacingDir = 1;
            } else if (ball.x > viewportW - ball.radius - 30 && this.ballFacingDir > 0) {
                this.ballFacingDir = -1;
            }

            // Switch trick after 3 seconds
            if (this.ballTrickTimer >= 3.0) {
                this.ballTrickTimer = 0;
                this.switchBallTrick();
            }
            return;
        }

        // Position bear on top of the ball
        const ballScreenX = ball.x;
        const ballScreenY = ball.y;

        // Bear sits on top of ball (ball radius above ball center)
        this.x = ballScreenX - this.width / 2 + window.scrollX;
        this.y = ballScreenY - ball.radius - this.height + window.scrollY;

        // Add slight sway for balance effect
        const sway = Math.sin(this.ballTrickPhase * 2) * 2;
        this.x += sway;

        // Kick: dismount and boot the ball away! (must run BEFORE generic trick switch resets ballTrickTimer)
        if (this.ballTrickState === 'kick' && this.ballTrickTimer >= 2.0) {
            this.isRidingBall = false;
            this.ballTrickState = null;
            this.ballTrickTimer = 0;
            // Bear hops slightly
            this.vy = -4;
            this.isGrounded = false;
            // Kick the ball in a random direction
            const kickDir = Math.random() > 0.5 ? 1 : -1;
            ball.applyImpulse(kickDir * 8, -6);
            return;
        }

        // Switch to a random trick every ~2 seconds
        if (this.ballTrickTimer >= 2.0) {
            this.ballTrickTimer = 0;
            this.switchBallTrick();
        }

        // Freeze physics while riding
        this.vx = 0;
        this.vy = 0;
        this.isGrounded = false;

        // Slightly press ball downward to show bear's weight
        ball.applyImpulse(0, 0.05 * dt);
    }

    switchBallTrick() {
        const BALL_WALK_MIN = 0.8;
        const BALL_WALK_MAX = 1.2;
        const tricks = ['balance', 'wave', 'spin', 'kick', 'ball-walk', 'ball-walk'];
        this.ballTrickState = tricks[Math.floor(Math.random() * tricks.length)];
        // Randomly flip facing direction on trick change
        if (Math.random() > 0.5) this.ballFacingDir *= -1;
        // Randomize ball-walk speed
        if (this.ballTrickState === 'ball-walk') {
            this.ballWalkSpeed = BALL_WALK_MIN + Math.random() * (BALL_WALK_MAX - BALL_WALK_MIN);
        }
    }

    performSoccerKick(ball, dx) {
        // Cooldown between kicks (wait for ball to travel before chasing)
        if (this.soccerKickCooldown > 0) return;

        this.isChasingBall = false;
        this.soccerKickCount++;

        // Aim kick towards the active mini soccer goal if enabled
        const kickDir = (ENABLE_SOCCER_GOAL && this.goalSide)
            ? (this.goalSide === 'right' ? 1 : -1)
            : (dx > 0 ? 1 : -1);
        const kickPower = 5 + Math.random() * 4; // 5~9
        const kickUp = -2 - Math.random() * 3;   // slight upward arc

        ball.applyImpulse(kickDir * kickPower, kickUp);

        // Bear does a little kick hop
        this.vx = kickDir * 2;
        this.vy = -3;
        this.isGrounded = false;
        this.soccerKicking = true;

        // Set cooldown: wait ~0.67 seconds before chasing again
        this.soccerKickCooldown = 0.67;

        // Clear kick animation after a short time
        clearTimeout(this._soccerKickAnimTimer);
        this._soccerKickAnimTimer = setTimeout(() => { this.soccerKicking = false; }, 300);

        // End soccer mode after enough kicks
        if (this.soccerKickCount >= this.soccerMaxKicks) {
            this.isSoccerMode = false;
            this.soccerKickCount = 0;
        }
    }

    checkSubtitleCollision() {
        if (this.isGrounded || this.isHangingSubtitle || this.vy > 0 || this.subtitleCooldown > 0) return;

        const subtitle = document.querySelector('.hero__role');
        if (!subtitle) return;

        const rect = subtitle.getBoundingClientRect();
        const subTop = rect.top + window.scrollY;
        const subBottom = subTop + rect.height;
        const subLeft = rect.left + window.scrollX;
        const subRight = subLeft + rect.width;

        const petCenterX = this.x + this.width / 2;
        const petTop = this.y;

        // Check if pet's top is near the subtitle bottom (reaching up to grab)
        if (petTop <= subBottom + 4 && petTop >= subTop - 8 &&
            petCenterX > subLeft - 10 && petCenterX < subRight + 10) {
            this.isHangingSubtitle = true;
            this.hangSubtitleTimer = 0;
            this.hangSwingPhase = 0;
            this.vx = 0;
            this.vy = 0;
            // Snap to the subtitle bottom
            this.y = subBottom - 4;
            // Clamp X within subtitle bounds
            this.hangAnchorX = Math.max(subLeft + 8, Math.min(subRight - 8, petCenterX)) - this.width / 2;
            this.x = this.hangAnchorX;
        }
    }

    updateSubtitleHang() {
        const dt = this._dt;
        this.hangSubtitleTimer += this._dtSec;
        this.hangSwingPhase += 0.06 * dt;

        // Gentle swinging motion
        const swingAmplitude = 3 * Math.max(0, 1 - this.hangSubtitleTimer / 3.0);
        this.x = this.hangAnchorX + Math.sin(this.hangSwingPhase) * swingAmplitude;

        // Slight vertical bob
        const bob = Math.sin(this.hangSwingPhase * 2) * 1;

        const subtitle = document.querySelector('.hero__role');
        if (subtitle) {
            const rect = subtitle.getBoundingClientRect();
            const subBottom = rect.top + window.scrollY + rect.height;
            this.y = subBottom - 4 + bob;
        }

        // After ~3 seconds, let go
        if (this.hangSubtitleTimer > 3.0) {
            this.isHangingSubtitle = false;
            this.vy = 1; // Gentle drop
            this.vx = (Math.random() - 0.5) * 3;
        }
    }

    checkCollisions() {
        this.isGrounded = false;
        this.isOnFooter = false;
        this.isHanging = false;

        const docWidth = document.documentElement.clientWidth;
        if (this.x < 0) {
            this.x = 0;
            this.vx *= -this.bounce;
        } else if (this.x + this.width > docWidth) {
            this.x = docWidth - this.width;
            this.vx *= -this.bounce;
        }

        const prevGroundedCard = this.groundedCard;
        let cards = [];
        if (this.dropThroughTimer <= 0) {
            const nowTs = performance.now();
            if (!this._platformCards || nowTs - (this._platformCacheTime || 0) > 1500) {
                this._platformCards = Array.from(document.querySelectorAll('.card, .stat-item, .tech-chip, .featured-project, footer, .footer'));
                this._platformCacheTime = nowTs;
            }
            cards = this._platformCards;
        }
        const petCenterX = this.x + this.width / 2;
        
        let bestGroundY = Infinity;
        let groundSlopeForce = 0;
        let bestGroundIsFooter = false;
        let bestGroundCard = null;
        let bestGroundAngle = 0;
        let bestGroundScale = 1;

        for (let card of cards) {
            const rect = card.getBoundingClientRect();
            const isFooter = card.matches('footer, .footer');
            const edge = this.getCardTopEdge(card, rect);
            const cardLeft = edge.leftX;
            const cardRight = edge.rightX;
            const cardTop = rect.top + window.scrollY;
            const borderRadius = isFooter ? 0 : 24;

            // Use pet's center to determine grounding. 
            // This prevents sticking in gaps between rounded corners of adjacent cards.
            if (petCenterX >= cardLeft && petCenterX <= cardRight) {
                const span = Math.max(1, cardRight - cardLeft);
                const u = (petCenterX - cardLeft) / span;
                const surfaceY = edge.leftY + (edge.rightY - edge.leftY) * u;
                let effectiveTop = surfaceY;

                // Corner logic (skip for flat full-width footer)
                if (borderRadius > 0) {
                    if (petCenterX < cardLeft + borderRadius) {
                        const dx = (cardLeft + borderRadius) - petCenterX;
                        effectiveTop = surfaceY + (borderRadius - Math.sqrt(Math.max(0, borderRadius * borderRadius - dx * dx)));
                    } else if (petCenterX > cardRight - borderRadius) {
                        const dx = petCenterX - (cardRight - borderRadius);
                        effectiveTop = surfaceY + (borderRadius - Math.sqrt(Math.max(0, borderRadius * borderRadius - dx * dx)));
                    }
                }

                // When already standing on this card, allow wider vertical tracking so
                // sudden 3D hover tilt stays locked under the pet's feet.
                const wasOnThisCard = (prevGroundedCard === card) && this.vy >= 0 && this.vy <= 4;
                const minFootY = wasOnThisCard ? effectiveTop - 36 : effectiveTop;
                const maxFootY = wasOnThisCard ? effectiveTop + 44 : effectiveTop + 25;

                if (this.y + this.height >= minFootY &&
                    this.y + this.height <= maxFootY &&
                    this.vy >= 0) {
                    
                    if (effectiveTop < bestGroundY) {
                        bestGroundY = effectiveTop;
                        bestGroundIsFooter = isFooter;
                        bestGroundCard = card;
                        bestGroundAngle = edge.angle;
                        // Keep minimum size at 1.0 (never shrink distant side), and enlarge
                        // proportionally as the tilted edge comes closer to the viewer.
                        const invScale = (1 - u) / edge.leftScale + u / edge.rightScale;
                        const rawScale = invScale > 0 ? (1 / invScale) : 1;
                        const baseScale = Math.min(1, edge.leftScale, edge.rightScale);
                        const nearDelta = Math.max(0, rawScale - baseScale);
                        bestGroundScale = Math.min(1.45, 1 + nearDelta * 1.8);
                        // Apply slope push if on rounded corner
                        if (effectiveTop > surfaceY) {
                            const side = (petCenterX < cardLeft + borderRadius) ? -1 : 1;
                            groundSlopeForce = side * 0.4;
                        } else {
                            groundSlopeForce = 0;
                        }
                    }
                    this.isGrounded = true;
                }
            }

            if (isFooter) continue;

            // Hanging / Wall-slide logic (Side edges)
            const edgeThreshold = 12;
            const cardBottom = cardTop + rect.height;
            const inWallRange = (ENABLE_WALL_JUMP && this.isWasdActive)
                ? (this.y + this.height > cardTop + 8 && this.y < cardBottom - 4)
                : (this.y > cardTop && this.y < cardTop + 40);
            if (this.wallJumpLockTimer <= 0 && inWallRange && !this.isGrounded) {
                if (Math.abs((this.x + this.width) - cardLeft) < edgeThreshold) {
                    this.x = cardLeft - this.width + 2;
                    this.isHanging = true;
                    this.hangSide = -1;
                } else if (Math.abs(this.x - cardRight) < edgeThreshold) {
                    this.x = cardRight - 2;
                    this.isHanging = true;
                    this.hangSide = 1;
                }
            }
        }

        if (ENABLE_WALL_JUMP) {
            // Viewport left/right wall-slide when airborne & pressing into the edge
            if (this.wallJumpLockTimer <= 0 && !this.isGrounded && this.isWasdActive && this.wasdKeys) {
                if (this.x <= 1 && this.wasdKeys.a) {
                    this.x = 0;
                    this.isHanging = true;
                    this.hangSide = 1;
                } else if (this.x + this.width >= docWidth - 1 && this.wasdKeys.d) {
                    this.x = docWidth - this.width;
                    this.isHanging = true;
                    this.hangSide = -1;
                }
            }

            // Gentle wall-slide friction while clinging to a wall
            if (this.isHanging && !this.isGrounded && this.vy > 1.8) {
                this.vy = 1.8;
            }
        }

        const smooth = Math.min(1, 0.22 * this._dt);
        if (this.isGrounded) {
            this.y = bestGroundY - this.height;
            this.vy = 0;
            this.vx += groundSlopeForce * this._dt;
            this.isOnFooter = bestGroundIsFooter;
            this.groundedCard = bestGroundCard;
            this.groundAngle += (bestGroundAngle - this.groundAngle) * smooth;
            this.groundScale += (bestGroundScale - this.groundScale) * smooth;
            if (Math.abs(this.groundAngle) < 0.001 && bestGroundAngle === 0) this.groundAngle = 0;
            if (Math.abs(this.groundScale - 1) < 0.002 && bestGroundScale === 1) this.groundScale = 1;
        } else {
            this.groundedCard = null;
            this.groundAngle += (0 - this.groundAngle) * smooth;
            this.groundScale += (1 - this.groundScale) * smooth;
            if (Math.abs(this.groundAngle) < 0.001) this.groundAngle = 0;
            if (Math.abs(this.groundScale - 1) < 0.002) this.groundScale = 1;
        }

        const viewportBottom = window.scrollY + window.innerHeight;
        if (this.y + this.height > viewportBottom) {
            this.y = viewportBottom - this.height;
            this.vy *= -this.bounce;
            if (Math.abs(this.vy) < 1) this.vy = 0;
            this.isGrounded = true;
            this.isOnFooter = false;
            this.groundedCard = null;
            this.groundAngle += (0 - this.groundAngle) * smooth;
            this.groundScale += (1 - this.groundScale) * smooth;
        }
    }

    // Project a 3D-tilted card's top edge (TL → TR) into document coordinates so the pet
    // stands flush on the slanted border instead of floating on the AABB rect.top.
    getCardTopEdge(card, rect) {
        const scrollX = window.scrollX;
        const scrollY = window.scrollY;
        const tilt = card._tiltState;
        if (!tilt || (Math.abs(tilt.rx) < 0.02 && Math.abs(tilt.ry) < 0.02)) {
            const s = (tilt && tilt.scale) ? tilt.scale : 1;
            return {
                leftX: rect.left + scrollX,
                leftY: rect.top + scrollY,
                rightX: rect.right + scrollX,
                rightY: rect.top + scrollY,
                leftScale: s,
                rightScale: s,
                angle: 0
            };
        }

        const cardScale = tilt.scale || 1;
        const hw = (card.offsetWidth || rect.width) * 0.5 * cardScale;
        const hh = (card.offsetHeight || rect.height) * 0.5 * cardScale;
        const rx = (tilt.rx || 0) * Math.PI / 180;
        const ry = (tilt.ry || 0) * Math.PI / 180;
        const cosX = Math.cos(rx), sinX = Math.sin(rx);
        const cosY = Math.cos(ry), sinY = Math.sin(ry);
        const p = tilt.p || 1000;

        const project = (lx, ly) => {
            // CSS transform order: perspective(p) rotateX(rx) rotateY(ry) scale3d(s)
            const x1 = lx * cosY;
            const z1 = -lx * sinY;
            const y2 = ly * cosX - z1 * sinX;
            const z2 = ly * sinX + z1 * cosX;
            const k = p / Math.max(10, p - z2);
            return { x: x1 * k, y: y2 * k, k };
        };

        const tl = project(-hw, -hh);
        const tr = project(hw, -hh);
        const bl = project(-hw, hh);
        const br = project(hw, hh);

        const minX = Math.min(tl.x, tr.x, bl.x, br.x);
        const minY = Math.min(tl.y, tr.y, bl.y, br.y);
        const originX = (rect.left + scrollX) - minX;
        const originY = (rect.top + scrollY) - minY;

        const leftX = originX + tl.x;
        const leftY = originY + tl.y;
        const rightX = originX + tr.x;
        const rightY = originY + tr.y;

        return {
            leftX,
            leftY,
            rightX,
            rightY,
            leftScale: tl.k * cardScale,
            rightScale: tr.k * cardScale,
            angle: Math.atan2(rightY - leftY, Math.max(1, rightX - leftX))
        };
    }

    applyPosition() {
        const docWidth = this.bubbleEl ? document.documentElement.clientWidth : 0;
        this.el.style.left = `${this.x}px`;
        this.el.style.top = `${this.y}px`;
        if (this.bubbleEl) {
            const s = this.groundScale || 1;
            const bubbleX = Math.max(36, Math.min(docWidth - 36, this.x + this.width / 2));
            const bubbleY = this.y + this.height * (1 - s) - 7;
            this.bubbleEl.style.left = `${bubbleX}px`;
            this.bubbleEl.style.top = `${bubbleY}px`;
        }
    }
}

class PixelPet extends PhysicsObject {
    constructor() {
        const el = document.createElement('div');
        el.className = 'pixel-pet pixel-pet--idle';
        document.body.appendChild(el);

        const firstCard = document.querySelector('.card, .stat-item, .featured-project');
        let startX = 100;
        let startY = 100;

        if (firstCard) {
            const rect = firstCard.getBoundingClientRect();
            startX = rect.left + rect.width / 2 - 16 + window.scrollX;
            startY = rect.top + window.scrollY - 32;
        }

        super(el, startX, startY);

        this.state = 'idle';
        this.isChasingBall = false;
        this.isRidingBall = false;
        this.ballTrickState = null;
        this.ballTrickTimer = 0;
        this.ballTrickPhase = 0;
        this._tiltForce = 0;
        this.isSoccerMode = false;
        this.soccerKickCount = 0;
        this.soccerMaxKicks = 0;
        this.soccerKickCooldown = 0;
        this.soccerKicking = false;
        this.isPC = window.matchMedia
            ? window.matchMedia('(hover: hover) and (pointer: fine)').matches
            : !('ontouchstart' in window);
        this.wasdKeys = { w: false, a: false, s: false, d: false };
        this.wasdJumpPressed = false;
        this.airJumpsLeft = 1;
        this.doubleJumpAnimTimer = 0;
        this.lastFaceDir = 1;
        this._lastTapTime = { a: 0, d: 0 };
        this.dashTimer = 0;
        this.dashDir = 0;
        this.dashCooldown = 0;
        this._dashGhostAccum = 0;
        this._doubleJumpGhostAccum = 0;
        this._zzzTimer = 0;
        this.bubbleEl = null;
        this.bubbleKeyEls = {};
        this._bubbleHidden = false;
        this.goalEl = null;
        this.goalScoreEl = null;
        this.goalBannerEl = null;
        this.goalSide = 'right';
        this.goalScore = 0;
        this.goalCooldown = 0;
        this._goalVisible = false;
        this._goalSwitchTimer = null;
        this.soccerGoalEnabled = ENABLE_SOCCER_GOAL;
        window.__pixelPet = this;
        this.init();
    }

    init() {
        this.initWasdControls();
        this.initSoccerGoal();
        this.tick();
        this.decideAction();
        this.initMobileTilt();
    }

    initWasdControls() {
        if (!this.isPC) return;

        // Create compact WASD speech bubble above the bear
        const bubble = document.createElement('div');
        bubble.className = 'pixel-pet-bubble';
        bubble.setAttribute('aria-hidden', 'true');
        bubble.innerHTML = `
            <div class="pixel-pet-bubble__body">
                <div class="pixel-pet-bubble__row">
                    <span class="pixel-pet-bubble__key" data-key="w">W</span>
                </div>
                <div class="pixel-pet-bubble__row">
                    <span class="pixel-pet-bubble__key" data-key="a">A</span>
                    <span class="pixel-pet-bubble__key" data-key="s">S</span>
                    <span class="pixel-pet-bubble__key" data-key="d">D</span>
                </div>
            </div>
        `;
        document.body.appendChild(bubble);
        this.bubbleEl = bubble;
        ['w', 'a', 's', 'd'].forEach(k => {
            this.bubbleKeyEls[k] = bubble.querySelector(`[data-key="${k}"]`);
        });

        const codeToKey = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd' };

        const isEditableTarget = (target) => {
            if (!target) return false;
            const tag = target.tagName;
            return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
        };

        window.addEventListener('keydown', (e) => {
            if (e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;
            const k = codeToKey[e.code];
            if (!k) return;
            if (k === 'w' && !this.wasdKeys.w) {
                this.wasdJumpPressed = true;
            }
            // Double-tap A/D to Dash
            if ((k === 'a' || k === 'd') && !this.wasdKeys[k] && this.isMouseInsideWindow()) {
                const now = performance.now();
                if (now - this._lastTapTime[k] < 260 && this.dashCooldown <= 0) {
                    this.dashDir = k === 'd' ? 1 : -1;
                    this.dashTimer = 0.16;
                    this.dashCooldown = 0.45;
                    this._dashGhostAccum = 0;
                    this.isHangingSubtitle = false;
                    this.isHanging = false;
                    this.vx = this.dashDir * 11.5;
                    if (!this.isGrounded) {
                        this.vy = Math.min(this.vy, -1);
                    }
                    this.spawnDashGhost(this.dashDir);
                    this._lastTapTime[k] = 0;
                } else {
                    this._lastTapTime[k] = now;
                }
            }
            this.wasdKeys[k] = true;
        });

        window.addEventListener('keyup', (e) => {
            const k = codeToKey[e.code];
            if (!k) return;
            this.wasdKeys[k] = false;
        });

        window.addEventListener('blur', () => {
            this.wasdKeys.w = false;
            this.wasdKeys.a = false;
            this.wasdKeys.s = false;
            this.wasdKeys.d = false;
            this.wasdJumpPressed = false;
        });
    }

    isMouseInsideWindow() {
        const ball = window.__cursorBall;
        return !(ball && ball.isFalling);
    }

    updateWasdState() {
        if (!this.isPC) return;

        this.updateSoccerGoal();

        if (this.doubleJumpAnimTimer > 0) {
            this.doubleJumpAnimTimer = Math.max(0, this.doubleJumpAnimTimer - this._dtSec);
            if (!this.isGrounded) {
                this._doubleJumpGhostAccum += this._dtSec;
                if (this._doubleJumpGhostAccum >= 0.065) {
                    this._doubleJumpGhostAccum = 0;
                    this.spawnDashGhost(this.lastFaceDir, '0 -64px');
                }
            }
        }
        if (this.dashTimer > 0) {
            this.dashTimer = Math.max(0, this.dashTimer - this._dtSec);
        }
        if (this.dashCooldown > 0) {
            this.dashCooldown = Math.max(0, this.dashCooldown - this._dtSec);
        }

        if (this.isGrounded || this.isHanging || this.isHangingSubtitle) {
            this.airJumpsLeft = 1;
            this.doubleJumpAnimTimer = 0;
        }

        const canControl = this.isMouseInsideWindow();

        // Sync bubble visibility (hide when mouse leaves window & ball is falling)
        if (this.bubbleEl) {
            const shouldHide = !canControl;
            if (shouldHide !== this._bubbleHidden) {
                this._bubbleHidden = shouldHide;
                this.bubbleEl.classList.toggle('pixel-pet-bubble--hidden', shouldHide);
            }
        }

        if (!canControl) {
            this.isWasdActive = false;
            this.wasdJumpPressed = false;
            ['w', 'a', 's', 'd'].forEach(k => {
                if (this.bubbleKeyEls[k]) {
                    this.bubbleKeyEls[k].classList.remove('pixel-pet-bubble__key--active');
                }
            });
            return;
        }

        const { w, a, s, d } = this.wasdKeys;
        this.isWasdActive = w || a || s || d || this.wasdJumpPressed;

        // Highlight pressed keys inside the speech bubble
        ['w', 'a', 's', 'd'].forEach(k => {
            if (this.bubbleKeyEls[k]) {
                this.bubbleKeyEls[k].classList.toggle('pixel-pet-bubble__key--active', this.wasdKeys[k]);
            }
        });

        // Allow immediate detach from subtitle when pressing WASD
        if (this.isHangingSubtitle && this.isWasdActive) {
            this.isHangingSubtitle = false;
            if (w || this.wasdJumpPressed) {
                this.vy = -10;
                this.airJumpsLeft = 1;
                this.wasdJumpPressed = false;
            } else if (s) {
                this.vy = 2;
            }
        }
    }

    applyWasdControls() {
        // Active Dash burst & afterimage trail
        if (this.dashTimer > 0) {
            this.vx = this.dashDir * 11.5;
            if (!this.isGrounded) {
                this.vy *= Math.pow(0.82, this._dt);
            }
            this._dashGhostAccum += this._dtSec;
            if (this._dashGhostAccum >= 0.038) {
                this._dashGhostAccum = 0;
                this.spawnDashGhost(this.dashDir);
            }
            return;
        }

        if (!this.isWasdActive) return;

        const dt = this._dt;
        const { w, a, s, d } = this.wasdKeys;

        // Horizontal movement
        const accel = this.isGrounded ? 0.9 : 0.55;
        const maxSpeed = 5.2;
        if (a && !d) {
            this.vx = Math.max(-maxSpeed, this.vx - accel * dt);
        } else if (d && !a) {
            this.vx = Math.min(maxSpeed, this.vx + accel * dt);
        }

        // Jump, Wall Jump (optional) & Double Jump
        if (this.wasdJumpPressed || (w && (this.isGrounded || (!ENABLE_WALL_JUMP && this.isHanging)))) {
            if (ENABLE_WALL_JUMP && this.isHanging && !this.isGrounded) {
                // Wall Jump: kick off in the opposite direction of the wall
                const kickDir = this.hangSide || 1;
                this.vx = kickDir * 7.8;
                this.vy = -12.5;
                this.x += kickDir * 4;
                this.isHanging = false;
                this.isGrounded = false;
                this.airJumpsLeft = 1;
                this.wallJumpLockTimer = 0.14;
                this.spawnDashGhost(kickDir);
            } else if (this.isGrounded || (!ENABLE_WALL_JUMP && this.isHanging)) {
                this.vy = -12.5;
                this.isGrounded = false;
                this.isHanging = false;
                this.airJumpsLeft = 1;
            } else if (this.wasdJumpPressed && this.airJumpsLeft > 0) {
                this.vy = -11.5;
                this.airJumpsLeft--;
                this.doubleJumpAnimTimer = 0.35;
                this._doubleJumpGhostAccum = 0;
                this.spawnDashGhost(this.lastFaceDir, '0 -64px');
            }
            this.wasdJumpPressed = false;
        }

        // Drop through card platform or fast-fall
        if (s) {
            if (this.isGrounded) {
                const viewportBottom = window.scrollY + window.innerHeight;
                if (this.y + this.height < viewportBottom - 2) {
                    this.dropThroughTimer = 0.24;
                    this.y += 4;
                    this.vy = Math.max(this.vy, 2);
                    this.isGrounded = false;
                }
            } else {
                this.vy = Math.min(16, this.vy + 0.7 * dt);
            }
        }
    }

    spawnDashGhost(dir, bgPos = '-64px -32px') {
        const ghost = document.createElement('div');
        ghost.className = 'pixel-pet-ghost';
        ghost.style.left = `${this.x}px`;
        ghost.style.top = `${this.y}px`;
        ghost.style.backgroundPosition = bgPos;
        ghost.style.transform = `scaleX(${dir || this.lastFaceDir || 1})`;
        document.body.appendChild(ghost);
        setTimeout(() => ghost.remove(), 300);
    }

    isLateNight() {
        const hour = new Date().getHours();
        return hour >= 1 && hour < 5;
    }

    updateSleepyReaction() {
        if (!this.isLateNight() || !this.isGrounded || this.isWasdActive || this.isChasingBall || Math.abs(this.vx) >= 0.3) {
            this._zzzTimer = 0;
            return;
        }
        this._zzzTimer += this._dtSec;
        if (this._zzzTimer >= 2.4) {
            this._zzzTimer = 0;
            this.spawnZzz();
        }
    }

    spawnZzz() {
        const z = document.createElement('span');
        z.className = 'pixel-pet-zzz';
        z.textContent = Math.random() > 0.4 ? 'Zzz' : 'z';
        z.style.left = `${this.x + this.width * 0.7}px`;
        z.style.top = `${this.y - 4}px`;
        document.body.appendChild(z);
        setTimeout(() => z.remove(), 1850);
    }

    initSoccerGoal() {
        if (!ENABLE_SOCCER_GOAL || !this.isPC) return;

        const goal = document.createElement('div');
        goal.className = 'pixel-pet-goal pixel-pet-goal--right pixel-pet-goal--hidden';
        goal.setAttribute('aria-hidden', 'true');
        goal.innerHTML = `
            <div class="pixel-pet-goal__banner">⚽ GOAL!</div>
            <div class="pixel-pet-goal__score">⚽ 0</div>
            <div class="pixel-pet-goal__frame"></div>
        `;
        document.body.appendChild(goal);

        this.goalEl = goal;
        this.goalScoreEl = goal.querySelector('.pixel-pet-goal__score');
        this.goalBannerEl = goal.querySelector('.pixel-pet-goal__banner');
    }

    setGoalSide(side, instant = false) {
        this.goalSide = side;
        if (!this.goalEl) return;
        if (instant) {
            this.goalEl.classList.add('pixel-pet-goal--no-transition');
        }
        this.goalEl.classList.toggle('pixel-pet-goal--right', side === 'right');
        this.goalEl.classList.toggle('pixel-pet-goal--left', side === 'left');
        if (instant) {
            void this.goalEl.offsetWidth;
            this.goalEl.classList.remove('pixel-pet-goal--no-transition');
        }
    }

    updateSoccerGoal() {
        if (!ENABLE_SOCCER_GOAL || !this.goalEl) return;

        if (this.goalCooldown > 0) {
            this.goalCooldown = Math.max(0, this.goalCooldown - this._dtSec);
        }

        const ball = window.__cursorBall;
        const shouldShow = Boolean(ball && ball.isFalling);

        const viewportW = document.documentElement.clientWidth;

        if (shouldShow !== this._goalVisible) {
            this._goalVisible = shouldShow;
            clearTimeout(this._goalSwitchTimer);
            if (shouldShow && ball) {
                // Place goal off-screen on the target side first, then animate slide-in
                const nextSide = ball.x < viewportW / 2 ? 'right' : 'left';
                this.setGoalSide(nextSide, true);
                this.goalEl.classList.remove('pixel-pet-goal--hidden');
            } else {
                this.goalEl.classList.add('pixel-pet-goal--hidden');
            }
        }

        if (!shouldShow || this.goalCooldown > 0) return;

        const goalWidth = 40;
        const goalTop = window.innerHeight - 70;
        const inVerticalRange = ball.y + ball.radius >= goalTop;
        const scoredRight = this.goalSide === 'right' && (ball.x + ball.radius >= viewportW - goalWidth);
        const scoredLeft = this.goalSide === 'left' && (ball.x - ball.radius <= goalWidth);

        if (inVerticalRange && (scoredRight || scoredLeft)) {
            this.triggerGoalScored(ball);
        }
    }

    triggerGoalScored(ball) {
        this.goalScore++;
        this.goalCooldown = 1.8;

        if (this.goalScoreEl) {
            this.goalScoreEl.textContent = `⚽ ${this.goalScore}`;
            this.goalScoreEl.classList.add('pixel-pet-goal__score--visible');
        }

        if (this.goalEl) {
            this.goalEl.classList.remove('pixel-pet-goal--scored');
            void this.goalEl.offsetWidth;
            this.goalEl.classList.add('pixel-pet-goal--scored');
        }

        if (this.goalBannerEl) {
            this.goalBannerEl.classList.add('pixel-pet-goal__banner--show');
            setTimeout(() => {
                if (this.goalBannerEl) {
                    this.goalBannerEl.classList.remove('pixel-pet-goal__banner--show');
                }
            }, 1200);
        }

        // Pop confetti around the goal
        this.spawnGoalConfetti();

        // Bounce ball back into play
        const bounceDir = this.goalSide === 'right' ? -1 : 1;
        ball.applyImpulse(bounceDir * 7, -5.5);

        // Bear celebrates with a happy hop if grounded
        if (this.isGrounded) {
            this.vy = -8;
            this.isGrounded = false;
        }

        // Slide out, switch to opposite side off-screen, then slide back in
        clearTimeout(this._goalSwitchTimer);
        this._goalSwitchTimer = setTimeout(() => {
            if (!this._goalVisible || !this.goalEl) return;
            this.goalEl.classList.add('pixel-pet-goal--hidden');
            this._goalSwitchTimer = setTimeout(() => {
                if (!this._goalVisible || !this.goalEl) return;
                this.setGoalSide(this.goalSide === 'right' ? 'left' : 'right', true);
                this.goalEl.classList.remove('pixel-pet-goal--hidden');
            }, 300);
        }, 1250);
    }

    spawnGoalConfetti() {
        const colors = ['#00e5a0', '#3b82f6', '#ffe082', '#ff8fb1', '#ffffff'];
        const originX = this.goalSide === 'right' ? document.documentElement.clientWidth - 24 : 24;
        const originY = window.innerHeight - 54;

        for (let i = 0; i < 8; i++) {
            const dot = document.createElement('span');
            dot.className = 'pixel-pet-goal__confetti';
            const dir = this.goalSide === 'right' ? -1 : 1;
            const tx = dir * (18 + Math.random() * 56);
            const ty = -(24 + Math.random() * 54);
            const rot = Math.round((Math.random() - 0.5) * 360);
            dot.style.left = `${originX}px`;
            dot.style.top = `${originY}px`;
            dot.style.background = colors[i % colors.length];
            dot.style.setProperty('--tx', `${tx}px`);
            dot.style.setProperty('--ty', `${ty}px`);
            dot.style.setProperty('--rot', `${rot}deg`);
            document.body.appendChild(dot);
            setTimeout(() => dot.remove(), 800);
        }
    }

    updateTiltIdleState() {
        if (!this._hasTiltSensor) {
            this.isTiltActive = false;
            return;
        }
        const TILT_IDLE_DELAY = 4000; // 4초간 기울기 변화가 없고 수평일 때만 자율 AI 허용
        const recentlyChanged = (performance.now() - this._lastTiltChangeTime) < TILT_IDLE_DELAY;
        const activelyTilted = Math.abs(this._tiltForce) > 0.08; // 데드존(3°) 밖으로 기울여 조작 중
        this.isTiltActive = recentlyChanged || activelyTilted;
    }

    triggerTiltJump() {
        const now = performance.now();
        if (now - this._lastTiltJumpTime < 650) return; // 손목 복귀 시 이중 점프 방지 쿨다운
        if (this.isRidingBall) return;

        if (this.isHangingSubtitle) {
            this.isHangingSubtitle = false;
            this.subtitleCooldown = 1.0;
            this.vy = -12;
            this.isGrounded = false;
            this._lastTiltJumpTime = now;
            this._lastTiltChangeTime = now;
            return;
        }

        if (this.isGrounded || this.isHanging) {
            this.vy = -13.5;
            this.isGrounded = false;
            this.isHanging = false;
            this.airJumpsLeft = 1;
            this._lastTiltJumpTime = now;
            this._lastTiltChangeTime = now;
        }
    }

    initMobileTilt() {
        // Only on actual mobile OS (Android / iOS / iPadOS) — never on desktop PCs even with touchscreens
        const isAndroid = /Android/i.test(navigator.userAgent);
        const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        if (!isAndroid && !isIOS) return;

        let hasSensorData = false;
        let hasOrientationData = false;
        let orientationBound = false;

        // Tilt-idle tracking (detect whether phone orientation is changing)
        let anchorTiltDeg = null;
        let anchorPitchDeg = null;

        // Mobile upward-flick pitch tracking
        let prevPitchDeg = null;
        let prevPitchTime = 0;
        let flickBasePitch = null;
        let flickBaseTime = 0;
        let flickDir = 0;

        const trackTiltChange = (tiltDeg, pitchDeg) => {
            const now = performance.now();
            this._hasTiltSensor = true;
            if (typeof tiltDeg === 'number' && !Number.isNaN(tiltDeg)) {
                if (anchorTiltDeg === null) {
                    anchorTiltDeg = tiltDeg;
                } else if (Math.abs(tiltDeg - anchorTiltDeg) > 1.8) {
                    anchorTiltDeg = tiltDeg;
                    this._lastTiltChangeTime = now;
                }
            }
            if (typeof pitchDeg === 'number' && !Number.isNaN(pitchDeg)) {
                if (anchorPitchDeg === null) {
                    anchorPitchDeg = pitchDeg;
                } else if (Math.abs(pitchDeg - anchorPitchDeg) > 2.0) {
                    anchorPitchDeg = pitchDeg;
                    this._lastTiltChangeTime = now;
                }
            }
        };

        const checkUpwardFlickPitch = (pitchDeg) => {
            if (typeof pitchDeg !== 'number' || Number.isNaN(pitchDeg)) return;
            const now = performance.now();
            if (prevPitchDeg === null) {
                prevPitchDeg = pitchDeg;
                prevPitchTime = now;
                flickBasePitch = pitchDeg;
                flickBaseTime = now;
                return;
            }
            const dtMs = now - prevPitchTime;
            if (dtMs < 12) return;
            const dPitch = pitchDeg - prevPitchDeg;
            prevPitchDeg = pitchDeg;
            prevPitchTime = now;

            // Ignore wraparound discontinuity
            if (Math.abs(dPitch) > 90) {
                flickBasePitch = pitchDeg;
                flickBaseTime = now;
                flickDir = 0;
                return;
            }

            const curDir = dPitch > 0.2 ? 1 : (dPitch < -0.2 ? -1 : 0);
            if (curDir === 0 || (flickDir !== 0 && curDir !== flickDir) || (now - flickBaseTime) > 240) {
                flickBasePitch = pitchDeg;
                flickBaseTime = now;
                flickDir = curDir;
            }

            const pitchVel = Math.abs(dPitch) / (dtMs / 1000); // deg/s
            const windowGain = Math.abs(pitchDeg - flickBasePitch); // pitch flick amplitude in degrees
            if (pitchVel > 65 && windowGain > 10) {
                this.triggerTiltJump();
                flickBasePitch = pitchDeg;
                flickBaseTime = now;
                flickDir = 0;
            }
        };

        const applyTiltDegrees = (deg, pitchDeg) => {
            if (typeof deg !== 'number' || Number.isNaN(deg)) return;
            hasSensorData = true;
            trackTiltChange(deg, pitchDeg);
            // Small deadzone so the bear stays steady when phone is held level
            const deadzoned = Math.abs(deg) < 3 ? 0 : deg;
            const tiltAngle = Math.max(-30, Math.min(30, deadzoned));
            this._tiltForce = tiltAngle * 0.04; // Gentle sliding
        };

        const handleOrientation = (e) => {
            const hasGamma = typeof e.gamma === 'number' && !Number.isNaN(e.gamma);
            const hasBeta = typeof e.beta === 'number' && !Number.isNaN(e.beta);
            if (hasGamma) {
                hasOrientationData = true;
                applyTiltDegrees(e.gamma, hasBeta ? e.beta : undefined);
            } else if (hasBeta) {
                trackTiltChange(undefined, e.beta);
            }
            if (hasBeta) {
                checkUpwardFlickPitch(e.beta);
            }
        };

        // Upward flick via gyro/accel + fallback tilt when deviceorientation is delayed
        const handleMotion = (e) => {
            const rot = e.rotationRate;
            if (rot && typeof rot.alpha === 'number' && !Number.isNaN(rot.alpha)) {
                if (Math.abs(rot.alpha) > 18 || Math.abs(rot.beta || 0) > 18 || Math.abs(rot.gamma || 0) > 18) {
                    this._hasTiltSensor = true;
                    this._lastTiltChangeTime = performance.now();
                }
                // Sharp pitch flick (either wrist direction)
                if (Math.abs(rot.alpha) > 85) {
                    this.triggerTiltJump();
                }
            }
            const linAcc = e.acceleration;
            if (linAcc) {
                const ay = typeof linAcc.y === 'number' && !Number.isNaN(linAcc.y) ? Math.abs(linAcc.y) : 0;
                const az = typeof linAcc.z === 'number' && !Number.isNaN(linAcc.z) ? Math.abs(linAcc.z) : 0;
                if (ay > 3.8 || az > 4.2) {
                    this.triggerTiltJump();
                }
            }
            if (hasOrientationData) return;
            const acc = e.accelerationIncludingGravity;
            if (acc && typeof acc.x === 'number' && !Number.isNaN(acc.x)) {
                const pitchDeg = (typeof acc.y === 'number' && typeof acc.z === 'number')
                    ? Math.atan2(acc.y, acc.z) * (180 / Math.PI)
                    : undefined;
                // On Android, tilting right yields negative acc.x (-9.8..+9.8 -> ~deg)
                applyTiltDegrees(-acc.x * 4.5, pitchDeg);
                if (pitchDeg !== undefined) checkUpwardFlickPitch(pitchDeg);
            }
        };

        const bindSensors = () => {
            if (orientationBound) {
                window.removeEventListener('deviceorientation', handleOrientation, true);
                window.removeEventListener('deviceorientationabsolute', handleOrientation, true);
                window.removeEventListener('devicemotion', handleMotion, true);
            }
            // Bind a single orientation stream to avoid alternating readings between relative & absolute frames
            if ('ondeviceorientation' in window || isIOS) {
                window.addEventListener('deviceorientation', handleOrientation, true);
            } else {
                window.addEventListener('deviceorientationabsolute', handleOrientation, true);
            }
            window.addEventListener('devicemotion', handleMotion, true);
            orientationBound = true;
        };

        // iOS 13+ requires explicit permission (show button ONLY on iOS/iPadOS)
        if (isIOS &&
            typeof DeviceOrientationEvent !== 'undefined' &&
            typeof DeviceOrientationEvent.requestPermission === 'function') {
            const enableBtn = document.createElement('button');
            enableBtn.type = 'button';
            enableBtn.className = 'tilt-enable-btn';
            enableBtn.textContent = '📱 기울기 활성화';
            enableBtn.setAttribute('aria-label', 'Enable tilt for bear movement');
            document.body.appendChild(enableBtn);

            enableBtn.addEventListener('click', () => {
                const reqs = [DeviceOrientationEvent.requestPermission()];
                if (typeof DeviceMotionEvent !== 'undefined' &&
                    typeof DeviceMotionEvent.requestPermission === 'function') {
                    reqs.push(DeviceMotionEvent.requestPermission().catch(() => 'denied'));
                }
                Promise.all(reqs)
                    .then(states => {
                        if (states.some(s => s === 'granted')) {
                            bindSensors();
                        }
                    })
                    .catch(console.error);
                enableBtn.remove();
            }, { once: true });
        } else if ('DeviceOrientationEvent' in window || 'DeviceMotionEvent' in window) {
            // Android + non-Safari: bind immediately AND re-wake on first scroll/touchstart if sensor stayed dormant
            bindSensors();

            // Try Generic Sensor API (GravitySensor) on Android Chrome as fallback when deviceorientation has no data
            if (isAndroid && typeof window.GravitySensor === 'function') {
                try {
                    const gSensor = new window.GravitySensor({ frequency: 30 });
                    gSensor.addEventListener('reading', () => {
                        // Do not mix GravitySensor pitch coordinate frame with active deviceorientation beta
                        if (hasOrientationData) return;
                        if (typeof gSensor.x === 'number') {
                            const pitchDeg = (typeof gSensor.y === 'number' && typeof gSensor.z === 'number')
                                ? Math.atan2(gSensor.y, gSensor.z) * (180 / Math.PI)
                                : undefined;
                            applyTiltDegrees(-gSensor.x * 4.5, pitchDeg);
                            if (pitchDeg !== undefined) checkUpwardFlickPitch(pitchDeg);
                        }
                    });
                    if (!document.hidden) gSensor.start();
                    document.addEventListener('visibilitychange', () => {
                        try {
                            if (document.hidden) gSensor.stop();
                            else if (!hasOrientationData) gSensor.start();
                        } catch (_) {}
                    });
                } catch (_) {
                    // Fallback to DeviceOrientation / DeviceMotion events
                }
            }

            const wakeSensors = () => {
                if (hasSensorData) {
                    window.removeEventListener('touchstart', wakeSensors, true);
                    window.removeEventListener('scroll', wakeSensors, true);
                    document.removeEventListener('visibilitychange', wakeSensors);
                    return;
                }
                bindSensors();
            };

            window.addEventListener('touchstart', wakeSensors, { passive: true, capture: true });
            window.addEventListener('scroll', wakeSensors, { passive: true, capture: true });
            document.addEventListener('visibilitychange', wakeSensors);
        }
    }

    decideAction() {
        const step = () => {
            if (document.hidden) return;
            if (!this.isGrounded || this.isHanging || this.isHangingSubtitle || this.isRidingBall || this.isChasingBall || this.isWasdActive || this.isTiltActive) return;

            const chance = Math.random();
            if (chance > 0.3) { // 70% chance to do something
                // When standing on footer, occasionally choose to drop down below it
                if (this.isOnFooter && chance < 0.55) {
                    const viewportBottom = window.scrollY + window.innerHeight;
                    if (this.y + this.height < viewportBottom - 2) {
                        this.dropThroughTimer = 0.24;
                        this.y += 4;
                        this.vy = 2;
                        this.isGrounded = false;
                        this.isOnFooter = false;
                        return;
                    }
                }

                const allCards = Array.from(document.querySelectorAll('.card, .stat-item, .tech-chip, .featured-project'));

                // ~15% chance: Jump to subtitle
                if (chance > 0.85) {
                    this.jumpToSubtitle();
                    return;
                }

                if (chance > 0.7) {
                    // ~15% chance: Jump to a nearby card
                    const nearbyCards = allCards.filter(card => {
                        const rect = card.getBoundingClientRect();
                        const cardX = rect.left + rect.width / 2 + window.scrollX;
                        const dist = Math.abs(this.x - cardX);
                        return dist > 50 && dist < 400;
                    });

                    if (nearbyCards.length > 0) {
                        const targetCard = nearbyCards[Math.floor(Math.random() * nearbyCards.length)];
                        const rect = targetCard.getBoundingClientRect();
                        this.jumpTowards(rect.left + rect.width / 2 + window.scrollX);
                        return;
                    }
                }

                // Default: Just walk around on the current platform
                this.vx = (Math.random() - 0.5) * 4;
            }
        };

        const start = () => {
            if (this._decideActionTimer || document.hidden) return;
            this._decideActionTimer = setInterval(step, 1500);
        };

        const stop = () => {
            if (!this._decideActionTimer) return;
            clearInterval(this._decideActionTimer);
            this._decideActionTimer = null;
        };

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                stop();
                this.stopTick();
            } else {
                start();
                this.startTick();
            }
        });

        start();
    }

    jumpTowards(targetX) {
        if (!this.isGrounded) return;

        const dx = targetX - this.x;
        // Limit horizontal velocity to max 8 pixels per frame
        this.vx = Math.max(-8, Math.min(8, dx * 0.04));
        this.vy = -10 - Math.random() * 4;
        this.isGrounded = false;
    }

    jumpToSubtitle() {
        if (!this.isGrounded) return;

        const subtitle = document.querySelector('.hero__role');
        if (!subtitle) return;

        const rect = subtitle.getBoundingClientRect();
        const subCenterX = rect.left + rect.width / 2 + window.scrollX;
        const subBottom = rect.top + window.scrollY + rect.height;

        // Calculate needed jump power based on vertical distance
        const dy = this.y - subBottom;
        if (dy < 20) return; // Too close or above - skip

        const dx = subCenterX - (this.x + this.width / 2);

        // Stronger jump to reach the subtitle
        const jumpPower = Math.min(18, Math.max(12, Math.sqrt(dy * 1.4)));
        this.vy = -jumpPower;

        // Calculate frames to reach top of arc
        const framesToApex = jumpPower / this.gravity;
        // Needed horizontal speed = distance / frames
        this.vx = Math.max(-10, Math.min(10, dx / framesToApex));

        this.isGrounded = false;
    }

    startTick() {
        if (this._tickRafId || document.hidden) return;
        this._lastFrameTime = 0;
        this._tickRafId = requestAnimationFrame((t) => this.tick(t));
    }

    stopTick() {
        if (this._tickRafId) {
            cancelAnimationFrame(this._tickRafId);
            this._tickRafId = 0;
        }
        this._lastFrameTime = 0;
    }

    tick(now) {
        this._tickRafId = 0;
        if (document.hidden) {
            this._lastFrameTime = 0;
            return;
        }
        if (!now) now = performance.now();
        const dtMs = this._lastFrameTime ? Math.min(now - this._lastFrameTime, 50) : 16.667;
        this._lastFrameTime = now;
        this._dt = dtMs / 16.667; // 1.0 at 60fps
        this._dtSec = dtMs / 1000;
        this.update();
        this.updateAnimations();
        this._tickRafId = requestAnimationFrame((t) => this.tick(t));
    }

    setAnimClass(cls) {
        if (this._activeAnimClass === cls) return;
        if (this._activeAnimClass) {
            this.el.classList.remove(this._activeAnimClass);
        } else {
            this.el.classList.remove(
                'pixel-pet--idle', 'pixel-pet--walking', 'pixel-pet--jumping',
                'pixel-pet--falling', 'pixel-pet--double-jump', 'pixel-pet--dashing', 'pixel-pet--hanging-subtitle', 'pixel-pet--chasing',
                'pixel-pet--riding-balance', 'pixel-pet--riding-wave', 'pixel-pet--riding-spin', 'pixel-pet--riding-kick',
                'pixel-pet--riding-ball-walk', 'pixel-pet--soccer-kick'
            );
        }
        this.el.classList.add(cls);
        this._activeAnimClass = cls;
    }

    updateAnimations() {
        if (Math.abs(this.vx) > 0.1) {
            this.lastFaceDir = this.vx > 0 ? 1 : -1;
        }

        if (this.dashTimer > 0) {
            this.setAnimClass('pixel-pet--dashing');
            this.el.style.setProperty('--face-dir', this.dashDir || this.lastFaceDir);
            this.el.style.transform = '';
            return;
        }

        if (this.isHangingSubtitle) {
            this.setAnimClass('pixel-pet--hanging-subtitle');
            this.el.style.transform = 'scaleX(1)';
            return;
        }

        // Riding the ball — circus tricks!
        if (this.isRidingBall && this.ballTrickState) {
            this.setAnimClass('pixel-pet--riding-' + this.ballTrickState);
            this.el.style.setProperty('--face-dir', this.ballFacingDir || 1);
            this.el.style.transform = '';
            return;
        }

        if (!this.isGrounded) {
            if (this.doubleJumpAnimTimer > 0) {
                this.setAnimClass('pixel-pet--double-jump');
                this.el.style.setProperty('--face-dir', this.lastFaceDir);
                this.el.style.transform = '';
                return;
            }
            if (this.vy < 0) this.setAnimClass('pixel-pet--jumping');
            else this.setAnimClass('pixel-pet--falling');
        } else if (this.soccerKicking) {
            this.setAnimClass('pixel-pet--soccer-kick');
            // Face the kick direction
            if (Math.abs(this.vx) > 0.1) {
                this.el.style.setProperty('--face-dir', this.vx > 0 ? 1 : -1);
                this.el.style.transform = '';
            }
            return;
        } else if (this.isChasingBall) {
            this.setAnimClass('pixel-pet--chasing');
        } else {
            if (Math.abs(this.vx) > 0.5) {
                this.setAnimClass('pixel-pet--walking');
            } else {
                this.setAnimClass('pixel-pet--idle');
            }
        }

        // Flip, tilt, and perspective-scale to match the 3D-tilted card depth
        const faceDir = Math.abs(this.vx) > 0.1 ? (this.vx > 0 ? 1 : -1) : (this.lastFaceDir || 1);
        const tiltDeg = (this.isGrounded && Math.abs(this.groundAngle) > 0.002)
            ? (this.groundAngle * 180 / Math.PI)
            : 0;
        const depthScale = this.groundScale || 1;
        const hasScale = Math.abs(depthScale - 1) > 0.002;
        if (tiltDeg !== 0 || hasScale) {
            const sx = (faceDir * depthScale).toFixed(3);
            const sy = depthScale.toFixed(3);
            this.el.style.transform = tiltDeg !== 0
                ? `rotate(${tiltDeg.toFixed(2)}deg) scale(${sx}, ${sy})`
                : `scale(${sx}, ${sy})`;
        } else {
            this.el.style.transform = `scaleX(${faceDir})`;
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Only run if we are on a page with cards (primarily index)
    // AND ensure we don't have a pet already
    if ((document.querySelector('.bento-grid') || document.querySelector('.card')) && !document.querySelector('.pixel-pet')) {
        setTimeout(() => {
            if (!document.querySelector('.pixel-pet')) {
                new PixelPet();
            }
        }, 1000);
    }
});
