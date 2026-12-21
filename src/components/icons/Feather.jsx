/**
 * Icon components — sourced from Lucide (react-icons/lu) for a consistent,
 * professional look. Each is a thin wrapper so all existing import paths
 * (import { IconX, IconPlay } from './icons/Feather.jsx') keep working.
 */
import { LuX, LuMinus, LuSquare, LuPlay, LuCheck, LuChevronDown } from 'react-icons/lu';

export function IconX(props)       { return <LuX size={16} {...props} />; }
export function IconMinus(props)   { return <LuMinus size={16} {...props} />; }
export function IconSquare(props)  { return <LuSquare size={16} {...props} />; }
export function IconPlay(props)    { return <LuPlay size={16} {...props} />; }
export function IconCheck(props)   { return <LuCheck size={16} {...props} />; }
export function IconChevronDown(props) { return <LuChevronDown size={16} {...props} />; }
