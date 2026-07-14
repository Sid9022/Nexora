import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { StatusSnapshot } from '../../shared/types';

type MicState = StatusSnapshot['micState'];

// One orchestrated sequence: idle → listening → thinking → responding
// Each state is a Framer Motion variant set on the outer motion.div,
// propagated to inner elements via custom variants.

const ORB_VARIANTS: Record<MicState, object> = {
  idle: {
    scale: 1,
    opacity: 0.6,
  },
  listening: {
    scale: 1.12,
    opacity: 1,
  },
  thinking: {
    scale: 0.9,
    opacity: 0.9,
    rotate: 360,
  },
  responding: {
    scale: 1.05,
    opacity: 1,
  },
};

const RING_VARIANTS: Record<MicState, object> = {
  idle: { scale: 0.95, opacity: 0 },
  listening: { scale: 1.3, opacity: 0.35 },
  thinking: { scale: 1.1, opacity: 0.2 },
  responding: { scale: 1.4, opacity: 0.2 },
};

const GLOW_COLOR: Record<MicState, string> = {
  idle: 'rgba(232,163,61,0.15)',
  listening: 'rgba(232,163,61,0.55)',
  thinking: 'rgba(45,212,191,0.4)',
  responding: 'rgba(45,212,191,0.3)',
};

const INNER_COLOR: Record<MicState, string> = {
  idle: '#B67C22',
  listening: '#E8A33D',
  thinking: '#2DD4BF',
  responding: '#2DD4BF',
};

interface Props {
  micState: MicState;
  size?: number;
}

export function AssistantOrb({ micState, size = 52 }: Props) {
  const isThinking = micState === 'thinking';

  return (
    <motion.div
      className="relative flex items-center justify-center flex-shrink-0"
      style={{ width: size, height: size }}
      animate={micState}
      variants={ORB_VARIANTS}
      transition={
        isThinking
          ? { duration: 1.2, repeat: Infinity, ease: 'linear', rotate: { repeat: Infinity } }
          : { duration: 0.4, ease: [0.2, 0.6, 0.2, 1] }
      }
    >
      {/* Outer glow ring */}
      <motion.div
        className="absolute inset-0 rounded-full"
        variants={RING_VARIANTS}
        animate={micState}
        style={{ background: `radial-gradient(circle, ${GLOW_COLOR[micState]} 0%, transparent 70%)` }}
        transition={{ duration: 0.4, ease: [0.2, 0.6, 0.2, 1] }}
      />

      {/* Core orb */}
      <motion.div
        className="relative rounded-full"
        style={{
          width: size * 0.6,
          height: size * 0.6,
          background: `radial-gradient(circle at 35% 35%, ${INNER_COLOR[micState]}, ${INNER_COLOR[micState]}88)`,
          boxShadow: `0 0 ${size * 0.35}px ${GLOW_COLOR[micState]}`,
        }}
        animate={
          micState === 'idle'
            ? { scale: [1, 1.06, 1], opacity: [0.85, 1, 0.85] }
            : micState === 'responding'
            ? { scale: [1, 1.04, 1], opacity: [1, 0.9, 1] }
            : {}
        }
        transition={
          micState === 'idle' || micState === 'responding'
            ? { duration: 3.8, repeat: Infinity, ease: 'easeInOut' }
            : {}
        }
      />

      {/* Thinking ring (spinner-like arc) */}
      <AnimatePresence>
        {isThinking && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 rounded-full border-2 border-transparent"
            style={{
              borderTopColor: '#2DD4BF',
              borderRightColor: '#2DD4BF44',
            }}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}
