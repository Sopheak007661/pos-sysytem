import React, { useEffect, useRef } from 'react';
import { findBackgroundTemplate } from '../utils/backgroundTemplates';

function drawTechGrid(ctx, width, height, state, time) {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#040d21');
    bg.addColorStop(0.5, '#09204d');
    bg.addColorStop(1, '#041230');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(width * 0.72, height * 0.24, 10, width * 0.72, height * 0.24, Math.max(width, height) * 0.55);
    glow.addColorStop(0, 'rgba(34, 211, 238, 0.16)');
    glow.addColorStop(0.5, 'rgba(37, 99, 235, 0.08)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    const gridSize = 56;
    ctx.strokeStyle = 'rgba(103, 178, 255, 0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= width; x += gridSize) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, height);
    }
    for (let y = 0; y <= height; y += gridSize) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();

    const nodes = state.nodes;
    for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < -10) n.x = width + 10;
        if (n.x > width + 10) n.x = -10;
        if (n.y < -10) n.y = height + 10;
        if (n.y > height + 10) n.y = -10;
    }

    const maxDist = Math.min(165, Math.max(110, width * 0.12));
    for (let i = 0; i < nodes.length; i += 1) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j += 1) {
            const b = nodes[j];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dist = Math.hypot(dx, dy);
            if (dist < maxDist) {
                const alpha = (1 - dist / maxDist) * 0.34;
                ctx.strokeStyle = `rgba(96, 165, 250, ${alpha.toFixed(3)})`;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.stroke();
            }
        }
    }

    for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        const pulse = 0.72 + Math.sin(time * 0.002 + n.phase) * 0.28;
        ctx.fillStyle = n.cyan
            ? `rgba(56, 224, 245, ${(0.88 * pulse).toFixed(3)})`
            : `rgba(129, 140, 248, ${(0.8 * pulse).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = n.cyan ? 'rgba(34, 211, 238, 0.18)' : 'rgba(99, 102, 241, 0.16)';
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r * 3.1, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawFlowWaves(ctx, width, height, time, palette) {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, palette.bgStart);
    bg.addColorStop(0.55, palette.bgMid);
    bg.addColorStop(1, palette.bgEnd);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(width * 0.78, height * 0.36, 10, width * 0.78, height * 0.36, Math.max(width, height) * 0.55);
    glow.addColorStop(0, palette.glow);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    const lines = 26;
    const t = time * 0.00055;
    for (let i = 0; i < lines; i += 1) {
        const progress = i / lines;
        ctx.beginPath();
        const alpha = 0.08 + Math.sin(progress * Math.PI) * 0.34;
        ctx.strokeStyle = palette.stroke(progress, alpha);
        ctx.lineWidth = i % 5 === 0 ? 1.5 : 0.9;
        const baseY = height * (0.18 + progress * 0.7);
        for (let x = 0; x <= width; x += 24) {
            const nx = x / width;
            const y = baseY
                + Math.sin(nx * 4.2 + t + progress * 3.6) * (height * 0.095)
                + Math.cos(nx * 2.4 - t * 0.8 + progress * 2.1) * (height * 0.065)
                - (nx - 0.3) * (height * 0.22);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }
}

function drawCyberDots(ctx, width, height, time) {
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#040717');
    bg.addColorStop(0.55, '#0e1033');
    bg.addColorStop(1, '#1a0f3d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(width * 0.5, height * 0.58, 20, width * 0.5, height * 0.58, Math.max(width, height) * 0.52);
    glow.addColorStop(0, 'rgba(139, 92, 246, 0.28)');
    glow.addColorStop(0.5, 'rgba(6, 182, 212, 0.12)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    const cols = Math.max(24, Math.min(48, Math.floor(width / 34)));
    const rows = 14;
    const t = time * 0.0012;
    for (let r = 0; r < rows; r += 1) {
        const depth = r / (rows - 1);
        for (let c = 0; c < cols; c += 1) {
            const nx = c / (cols - 1);
            const x = nx * width;
            const wave = Math.sin(nx * 6 + t + depth * 2.8) * 28 + Math.cos(nx * 3.5 - t * 0.7 + depth * 3.2) * 18;
            const y = height * (0.28 + depth * 0.66) + wave;
            const radius = 1.1 + depth * 1.9;
            const hue = 190 + nx * 115;
            const alpha = 0.2 + depth * 0.62;
            ctx.fillStyle = `hsla(${hue.toFixed(0)}, 90%, 70%, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}

export default function BackgroundLayer({ settings }) {
    const canvasRef = useRef(null);
    const template = findBackgroundTemplate(settings?.id);

    useEffect(() => {
        if (template.type !== 'canvas') return undefined;
        const canvas = canvasRef.current;
        if (!canvas) return undefined;
        const ctx = canvas.getContext('2d');
        if (!ctx) return undefined;

        const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let width = window.innerWidth;
        let height = window.innerHeight;
        let rafId = 0;
        let running = true;

        const state = {
            nodes: []
        };

        function seedNodes() {
            const count = Math.max(22, Math.min(54, Math.floor((width * height) / 28000)));
            state.nodes = Array.from({ length: count }, (_, idx) => ({
                x: Math.random() * width,
                y: Math.random() * height,
                vx: (Math.random() - 0.5) * 0.38,
                vy: (Math.random() - 0.5) * 0.38,
                r: 1.6 + Math.random() * 2.1,
                cyan: idx % 3 !== 0,
                phase: Math.random() * Math.PI * 2
            }));
        }

        function resize() {
            width = window.innerWidth;
            height = window.innerHeight;
            const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
            canvas.width = Math.floor(width * dpr);
            canvas.height = Math.floor(height * dpr);
            canvas.style.width = `${width}px`;
            canvas.style.height = `${height}px`;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            if (template.id === 'tech-grid') seedNodes();
        }

        function renderFrame(time) {
            if (template.id === 'tech-grid') {
                drawTechGrid(ctx, width, height, state, time);
            } else if (template.id === 'blue-wave') {
                drawFlowWaves(ctx, width, height, time, {
                    bgStart: '#02081c',
                    bgMid: '#071d56',
                    bgEnd: '#043c8f',
                    glow: 'rgba(14, 165, 233, 0.34)',
                    stroke: (p, a) => `rgba(${Math.round(35 + p * 70)}, ${Math.round(145 + p * 95)}, 255, ${a.toFixed(3)})`
                });
            } else if (template.id === 'purple-wave') {
                drawFlowWaves(ctx, width, height, time, {
                    bgStart: '#0c0521',
                    bgMid: '#24084c',
                    bgEnd: '#460a6b',
                    glow: 'rgba(217, 70, 239, 0.34)',
                    stroke: (p, a) => `rgba(${Math.round(168 + p * 80)}, ${Math.round(60 + p * 75)}, 248, ${a.toFixed(3)})`
                });
            } else if (template.id === 'cyber-dots') {
                drawCyberDots(ctx, width, height, time);
            }
        }

        let lastFrameTime = 0;
        function loop(time) {
            if (!running) return;
            if (time - lastFrameTime >= 32) {
                lastFrameTime = time;
                renderFrame(time);
            }
            rafId = window.requestAnimationFrame(loop);
        }

        function handleVisibility() {
            if (document.hidden) {
                if (rafId) {
                    window.cancelAnimationFrame(rafId);
                    rafId = 0;
                }
            } else if (!reduceMotion && !rafId) {
                rafId = window.requestAnimationFrame(loop);
            }
        }

        resize();
        renderFrame(0);
        if (!reduceMotion) {
            rafId = window.requestAnimationFrame(loop);
        }

        window.addEventListener('resize', resize);
        document.addEventListener('visibilitychange', handleVisibility);
        return () => {
            running = false;
            if (rafId) window.cancelAnimationFrame(rafId);
            window.removeEventListener('resize', resize);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, [template.id, template.type]);

    if (template.id === 'default') return null;

    return <div className="app-bg-layer no-print" aria-hidden="true">
        <div className="app-bg-media">
            {template.type === 'canvas' && <canvas ref={canvasRef} className="app-bg-canvas" />}
            {template.type === 'css' && <div className={`app-bg-mesh is-${template.id}`}>
                <span className="app-bg-blob is-one" />
                <span className="app-bg-blob is-two" />
                <span className="app-bg-blob is-three" />
            </div>}
            {template.type === 'image' && <img className="app-bg-image" src={template.image} alt="" decoding="async" style={{ objectPosition: template.position || 'center' }} />}
        </div>
        <div className="app-bg-scrim" />
    </div>;
}
