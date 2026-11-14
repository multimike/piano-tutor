/**
 * Small shared primitives. CONTRACT (props fixed):
 *  - Modal: backdrop click / Escape closes; focus trap-lite (focus first button); title heading.
 *  - StatTile: value + label (+ optional hint tooltip / trend chip).
 *  - ProgressBar: 0–1 value.
 *  - Segmented<T>: seg control with aria-pressed buttons.
 *  - StageBadge: friendly chip for a SongStage (uses practice/coach STAGE_INFO title).
 *  - EmptyState: icon/emoji + title + text + optional action.
 */
import type { ReactNode } from 'react';
import type { SongStage } from '../../core/types';

export function Modal(_p: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }): JSX.Element { throw new Error('TODO'); }
export function StatTile(_p: { value: ReactNode; label: string; hint?: string; trend?: 'up' | 'down' | 'flat' }): JSX.Element { throw new Error('TODO'); }
export function ProgressBar(_p: { value: number; label?: string }): JSX.Element { throw new Error('TODO'); }
export function Segmented<T extends string | number>(_p: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; ariaLabel: string }): JSX.Element { throw new Error('TODO'); }
export function StageBadge(_p: { stage: SongStage }): JSX.Element { throw new Error('TODO'); }
export function EmptyState(_p: { icon: string; title: string; text?: string; action?: ReactNode }): JSX.Element { throw new Error('TODO'); }
