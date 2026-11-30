import React from 'react';
import {
  Button as DsButton,
  type ButtonProps as DsButtonProps,
} from '../../design-system/primitives';

export { HapticTvRemote, type HapticTvRemoteProps } from './HapticTvRemote';
export {
  Button,
  IconButton,
  Input,
  Chip,
  Tag,
  Badge,
  Avatar,
  Skeleton,
  SkeletonPosterGrid,
  SkeletonRow,
  Divider,
  Tooltip,
  Popover,
  Sheet,
  BottomSheet,
  Modal,
  ToastViewport,
  toast,
  Tabs,
  Segmented,
  SegmentedControl,
  Switch,
  Checkbox,
  Radio,
  Select,
  Rail,
  Card,
  EmptyState,
  EmptyStateCard,
  ProgressBar,
  Spinner,
  CommandPalette,
  LiveBadge,
  MediaCard,
  Poster,
  type IconButtonProps,
  type BottomSheetProps,
  type SegmentedControlProps,
  type SegmentedOption,
  type EmptyStateCardProps,
  type ChipProps,
  type CardProps,
  type PosterProps,
} from '../../design-system/primitives';

export interface PrimaryButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  fullWidth?: boolean;
  size?: 'md' | 'lg';
  loading?: boolean;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = ({
  size = 'md',
  ...props
}) => <DsButton variant="primary" size={size} {...(props as DsButtonProps)} />;

export interface SecondaryButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  fullWidth?: boolean;
  active?: boolean;
  size?: 'md' | 'lg';
  loading?: boolean;
}

export const SecondaryButton: React.FC<SecondaryButtonProps> = ({
  active = false,
  size = 'md',
  className = '',
  ...props
}) => (
  <DsButton
    variant="secondary"
    size={size}
    className={`${active ? 'bg-white/[0.14] border-white/25 text-white' : ''} ${className}`}
    {...(props as DsButtonProps)}
  />
);

export { Input as StandardInput, type InputProps as StandardInputProps } from '../../design-system/primitives';
