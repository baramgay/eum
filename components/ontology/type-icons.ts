/**
 * Object Type 아이콘 화이트리스트
 * ontology-schema.yaml object_types[*].icon 문자열을 lucide-react 컴포넌트로 매핑한다.
 * 정적 맵만 사용 — 미등록/오타 아이콘은 Circle(기본 도트)로 폴백한다.
 */
import {
  MapPin,
  Users,
  Briefcase,
  Building,
  Library,
  Dumbbell,
  Palette,
  HeartHandshake,
  Theater,
  Sparkles,
  Landmark,
  Trees,
  Mountain,
  AlertTriangle,
  Store,
  Wind,
  Cross,
  GraduationCap,
  Bus,
  Home,
  Droplets,
  Shield,
  Circle,
  type LucideIcon,
} from 'lucide-react'

const TYPE_ICONS: Record<string, LucideIcon> = {
  'map-pin': MapPin,
  users: Users,
  briefcase: Briefcase,
  building: Building,
  library: Library,
  dumbbell: Dumbbell,
  palette: Palette,
  'heart-handshake': HeartHandshake,
  theater: Theater,
  sparkles: Sparkles,
  landmark: Landmark,
  trees: Trees,
  mountain: Mountain,
  'alert-triangle': AlertTriangle,
  store: Store,
  wind: Wind,
  cross: Cross,
  'graduation-cap': GraduationCap,
  bus: Bus,
  home: Home,
  droplets: Droplets,
  shield: Shield,
}

/** icon 문자열에 대응하는 lucide 컴포넌트를 반환. 미등록이면 Circle 폴백 */
export function getTypeIcon(icon: string | undefined): LucideIcon {
  return (icon && TYPE_ICONS[icon]) || Circle
}
