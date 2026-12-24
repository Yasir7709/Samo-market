import React from 'react';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect } from 'react-native-svg';

type Scene = { wall: string; floor: string; floorY?: number; draw: () => React.ReactNode };

const shadow = (cx: number, cy: number, rx: number) => <Ellipse cx={cx} cy={cy} rx={rx} ry={5} fill="#000" opacity={0.12} />;

const frame = (x: number, y: number) => (
  <G>
    <Rect x={x} y={y} width={40} height={48} fill="#FFFFFF" />
    <Rect x={x + 5} y={y + 5} width={30} height={38} fill="#8FB3AE" />
    <Circle cx={x + 24} cy={y + 17} r={6} fill="#F2D28B" />
    <Path d={`M${x + 5} ${y + 36} Q${x + 15} ${y + 22} ${x + 24} ${y + 31} T${x + 35} ${y + 30} V${y + 43} H${x + 5} Z`} fill="#3F6E68" />
  </G>
);

const SCENES: Record<string, Scene> = {
  sofa: {
    wall: '#E9E5DC', floor: '#CDBFA8', floorY: 146,
    draw: () => (
      <G>
        {frame(122, 22)}
        {shadow(100, 152, 72)}
        <Rect x={46} y={136} width={6} height={14} fill="#7A4A2A" />
        <Rect x={148} y={136} width={6} height={14} fill="#7A4A2A" />
        <Rect x={40} y={78} width={120} height={40} rx={12} fill="#2E6B6B" />
        <Rect x={34} y={108} width={132} height={32} rx={6} fill="#2A6262" />
        <Rect x={46} y={104} width={52} height={20} rx={6} fill="#3A8080" />
        <Rect x={102} y={104} width={52} height={20} rx={6} fill="#3A8080" />
        <Rect x={22} y={92} width={26} height={50} rx={11} fill="#285858" />
        <Rect x={152} y={92} width={26} height={50} rx={11} fill="#285858" />
        <Rect x={54} y={86} width={26} height={24} rx={5} fill="#E9B95C" transform="rotate(-10 67 98)" />
      </G>
    ),
  },
  bike: {
    wall: '#DCE6EA', floor: '#BFCDD3', floorY: 150,
    draw: () => (
      <G>
        {shadow(100, 158, 70)}
        <Circle cx={56} cy={126} r={28} stroke="#2B3A44" strokeWidth={5} fill="none" />
        <Circle cx={144} cy={126} r={28} stroke="#2B3A44" strokeWidth={5} fill="none" />
        <Circle cx={56} cy={126} r={3} fill="#2B3A44" />
        <Circle cx={144} cy={126} r={3} fill="#2B3A44" />
        <Path d="M56 126 L94 126 L128 88 L80 88 Z M94 126 L76 78 M128 88 L144 126 M126 80 L130 68" stroke="#6E7F45" strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
        <Line x1={68} y1={76} x2={88} y2={76} stroke="#2B3A44" strokeWidth={6} strokeLinecap="round" />
        <Path d="M120 66 L136 66 L142 72" stroke="#2B3A44" strokeWidth={5} strokeLinecap="round" fill="none" />
        <Circle cx={94} cy={126} r={7} fill="#2B3A44" />
      </G>
    ),
  },
  phone: {
    wall: '#F1E3E0', floor: '#E2CFC9', floorY: 156,
    draw: () => (
      <G transform="rotate(-9 100 100)">
        {shadow(100, 170, 40)}
        <Rect x={64} y={28} width={72} height={138} rx={14} fill="#2D2A33" />
        <Rect x={70} y={36} width={60} height={122} rx={9} fill="#F29E5C" />
        <Circle cx={112} cy={62} r={10} fill="#F6D08A" />
        <Path d="M70 100 Q90 84 108 98 T130 96 V158 H70 Z" fill="#D9604A" />
        <Path d="M70 126 Q92 110 112 126 T130 122 V150 Q130 158 121 158 H79 Q70 158 70 150 Z" fill="#7C3F5C" />
        <Rect x={90} y={40} width={20} height={4} rx={2} fill="#2D2A33" />
      </G>
    ),
  },
  fridge: {
    wall: '#F3E9D2', floor: '#E4D3B0', floorY: 150,
    draw: () => (
      <G>
        {shadow(100, 156, 44)}
        <Rect x={62} y={34} width={76} height={120} rx={8} fill="#FAFAF7" stroke="#DCD4C4" strokeWidth={2} />
        <Line x1={62} y1={80} x2={138} y2={80} stroke="#DCD4C4" strokeWidth={2} />
        <Rect x={70} y={48} width={4} height={22} rx={2} fill="#6B645A" />
        <Rect x={70} y={90} width={4} height={30} rx={2} fill="#6B645A" />
        <Rect x={104} y={96} width={14} height={10} rx={2} fill="#E9B95C" />
        <Rect x={92} y={20} width={16} height={14} rx={3} fill="#C9674A" />
        <Path d="M100 20 Q92 8 86 12 M100 20 Q108 6 116 12" stroke="#4E8A5A" strokeWidth={4} fill="none" strokeLinecap="round" />
      </G>
    ),
  },
  deskChair: {
    wall: '#E6E9EE', floor: '#C9CED6', floorY: 150,
    draw: () => (
      <G>
        {shadow(100, 160, 46)}
        <Rect x={70} y={30} width={60} height={64} rx={14} fill="#33363D" />
        <Rect x={78} y={38} width={44} height={48} rx={10} fill="#4A5160" />
        <Rect x={64} y={98} width={72} height={18} rx={8} fill="#33363D" />
        <Rect x={96} y={116} width={8} height={24} fill="#6B6F78" />
        <Path d="M60 150 L100 138 L140 150 M100 138 L100 154" stroke="#33363D" strokeWidth={6} strokeLinecap="round" fill="none" />
        <Circle cx={60} cy={154} r={5} fill="#1F2126" />
        <Circle cx={140} cy={154} r={5} fill="#1F2126" />
        <Circle cx={100} cy={158} r={5} fill="#1F2126" />
        <Rect x={56} y={84} width={8} height={26} rx={4} fill="#33363D" />
        <Rect x={136} y={84} width={8} height={26} rx={4} fill="#33363D" />
      </G>
    ),
  },
  controller: {
    wall: '#E3E0EF', floor: '#CAC5DD', floorY: 140,
    draw: () => (
      <G>
        {shadow(100, 150, 58)}
        <Path d="M60 88 Q62 72 80 72 H120 Q138 72 140 88 L152 128 Q156 146 140 146 Q128 146 120 130 H80 Q72 146 60 146 Q44 146 48 128 Z" fill="#2F2C3A" />
        <Rect x={66} y={96} width={24} height={8} rx={2} fill="#8E89A6" />
        <Rect x={74} y={88} width={8} height={24} rx={2} fill="#8E89A6" />
        <Circle cx={128} cy={92} r={5} fill="#E9B95C" />
        <Circle cx={138} cy={102} r={5} fill="#6E7F45" />
        <Circle cx={118} cy={102} r={5} fill="#5FA08A" />
        <Circle cx={128} cy={112} r={5} fill="#6B8FD6" />
        <Circle cx={92} cy={122} r={8} fill="#4A4658" />
        <Circle cx={112} cy={122} r={8} fill="#4A4658" />
      </G>
    ),
  },
  tv: {
    wall: '#E9E5DC', floor: '#CDBFA8', floorY: 150,
    draw: () => (
      <G>
        {shadow(100, 156, 70)}
        <Rect x={36} y={118} width={128} height={30} rx={4} fill="#8B5E3C" />
        <Line x1={100} y1={122} x2={100} y2={144} stroke="#6E472B" strokeWidth={2} />
        <Rect x={92} y={108} width={16} height={10} fill="#2A2B2E" />
        <Rect x={40} y={36} width={120} height={74} rx={4} fill="#1F2023" />
        <Rect x={45} y={41} width={110} height={64} fill="#6FA3B8" />
        <Circle cx={128} cy={60} r={8} fill="#F2D28B" />
        <Path d="M45 92 Q70 70 92 86 T155 82 V105 H45 Z" fill="#3F6E68" />
      </G>
    ),
  },
  table: {
    wall: '#EFE7DA', floor: '#D6C3A5', floorY: 140,
    draw: () => (
      <G>
        {shadow(100, 158, 78)}
        <Rect x={24} y={70} width={14} height={50} rx={4} fill="#5E7F6E" />
        <Rect x={24} y={110} width={30} height={8} rx={3} fill="#5E7F6E" />
        <Rect x={26} y={118} width={4} height={38} fill="#4C6A5B" />
        <Rect x={162} y={70} width={14} height={50} rx={4} fill="#5E7F6E" />
        <Rect x={146} y={110} width={30} height={8} rx={3} fill="#5E7F6E" />
        <Rect x={170} y={118} width={4} height={38} fill="#4C6A5B" />
        <Rect x={42} y={96} width={116} height={10} rx={3} fill="#9A6A44" />
        <Rect x={50} y={106} width={6} height={50} fill="#7C5333" />
        <Rect x={144} y={106} width={6} height={50} fill="#7C5333" />
        <Ellipse cx={100} cy={90} rx={12} ry={6} fill="#FFFFFF" />
        <Rect x={95} y={78} width={10} height={12} rx={2} fill="#C9674A" />
      </G>
    ),
  },
  lamp: {
    wall: '#EDE6DA', floor: '#D3C4AC', floorY: 152,
    draw: () => (
      <G>
        {shadow(100, 158, 28)}
        <Path d="M78 30 H122 L134 68 H66 Z" fill="#F0C66E" />
        <Rect x={98} y={68} width={4} height={82} fill="#3A3733" />
        <Ellipse cx={100} cy={152} rx={20} ry={5} fill="#3A3733" />
        <Path d="M70 68 L50 110 H150 L130 68 Z" fill="#F7E3AE" opacity={0.35} />
      </G>
    ),
  },
  guitar: {
    wall: '#F0E2D3', floor: '#D9C2A8', floorY: 156,
    draw: () => (
      <G transform="rotate(18 100 100)">
        {shadow(100, 170, 40)}
        <Rect x={95} y={18} width={10} height={80} fill="#5A3A24" />
        <Rect x={92} y={10} width={16} height={18} rx={3} fill="#3E2718" />
        <Circle cx={100} cy={104} r={24} fill="#C9803F" />
        <Circle cx={100} cy={138} r={30} fill="#C9803F" />
        <Circle cx={100} cy={110} r={9} fill="#3E2718" />
        <Rect x={88} y={140} width={24} height={5} rx={2} fill="#3E2718" />
      </G>
    ),
  },
  stroller: {
    wall: '#E2EBE5', floor: '#C5D3CA', floorY: 150,
    draw: () => (
      <G>
        {shadow(100, 160, 52)}
        <Path d="M56 96 A44 44 0 0 1 100 52 V96 Z" fill="#5E8C7A" />
        <Path d="M56 96 H142 Q140 126 108 126 H82 Q58 126 56 96 Z" fill="#7FA898" />
        <Path d="M142 96 L156 60 H166" stroke="#33363D" strokeWidth={5} strokeLinecap="round" fill="none" />
        <Path d="M76 126 L66 148 M120 126 L134 148" stroke="#33363D" strokeWidth={4} fill="none" />
        <Circle cx={66} cy={150} r={9} fill="#33363D" />
        <Circle cx={134} cy={150} r={9} fill="#33363D" />
      </G>
    ),
  },
  washer: {
    wall: '#E4EAF0', floor: '#C6D0DA', floorY: 152,
    draw: () => (
      <G>
        {shadow(100, 158, 46)}
        <Rect x={58} y={40} width={84} height={112} rx={8} fill="#FAFAF7" stroke="#D3DAE1" strokeWidth={2} />
        <Line x1={58} y1={62} x2={142} y2={62} stroke="#D3DAE1" strokeWidth={2} />
        <Circle cx={126} cy={51} r={5} fill="#6B645A" />
        <Rect x={68} y={48} width={30} height={6} rx={3} fill="#9CC3D5" />
        <Circle cx={100} cy={106} r={30} fill="#D3DAE1" />
        <Circle cx={100} cy={106} r={23} fill="#9CC3D5" />
        <Path d="M84 108 Q100 98 116 108" stroke="#FFFFFF" strokeWidth={3} fill="none" opacity={0.7} />
      </G>
    ),
  },
  microwave: {
    wall: '#EFE6DA', floor: '#D6C6AF', floorY: 128,
    draw: () => (
      <G>
        <Rect x={0} y={128} width={200} height={10} fill="#B79B78" />
        {shadow(100, 128, 60)}
        <Rect x={44} y={66} width={112} height={62} rx={6} fill="#D9D6CF" />
        <Rect x={52} y={74} width={72} height={46} rx={4} fill="#2F3338" />
        <Rect x={58} y={80} width={30} height={10} rx={2} fill="#4A5058" />
        <Rect x={132} y={78} width={16} height={8} rx={2} fill="#2F3338" />
        <Circle cx={140} cy={98} r={5} fill="#8C8880" />
        <Circle cx={140} cy={112} r={5} fill="#8C8880" />
      </G>
    ),
  },
  bookshelf: {
    wall: '#ECE5D9', floor: '#D2C2A6', floorY: 156,
    draw: () => (
      <G>
        {shadow(100, 160, 50)}
        <Rect x={54} y={22} width={92} height={136} rx={3} fill="#A7744B" />
        <Rect x={60} y={28} width={80} height={36} fill="#EFE3CF" />
        <Rect x={60} y={70} width={80} height={36} fill="#EFE3CF" />
        <Rect x={60} y={112} width={80} height={40} fill="#EFE3CF" />
        <Rect x={64} y={36} width={8} height={28} fill="#8A4B2A" />
        <Rect x={74} y={40} width={10} height={24} fill="#2E6B6B" />
        <Rect x={86} y={34} width={7} height={30} fill="#E9B95C" />
        <Rect x={98} y={38} width={9} height={26} fill="#33363D" transform="rotate(12 102 51)" />
        <Rect x={66} y={78} width={9} height={28} fill="#5E8C7A" />
        <Rect x={77} y={82} width={8} height={24} fill="#D98E3E" />
        <Rect x={112} y={84} width={20} height={22} rx={3} fill="#C9674A" />
        <Rect x={68} y={122} width={11} height={30} fill="#6B8FD6" />
        <Rect x={81} y={126} width={8} height={26} fill="#8A4B2A" />
        <Rect x={92} y={120} width={10} height={32} fill="#2E6B6B" />
      </G>
    ),
  },
  camera: {
    wall: '#E9E4EE', floor: '#CFC7D8', floorY: 140,
    draw: () => (
      <G>
        {shadow(100, 146, 58)}
        <Rect x={84} y={60} width={34} height={16} rx={3} fill="#2B2B2E" />
        <Rect x={44} y={72} width={112} height={70} rx={10} fill="#2B2B2E" />
        <Rect x={44} y={90} width={112} height={34} fill="#3C3C42" />
        <Circle cx={100} cy={107} r={28} fill="#1C1C1F" />
        <Circle cx={100} cy={107} r={19} fill="#3E5A73" />
        <Circle cx={94} cy={101} r={5} fill="#9CC3D5" />
        <Rect x={130} y={64} width={14} height={8} rx={2} fill="#8A4B2A" />
      </G>
    ),
  },
  laptop: {
    wall: '#E6ECEA', floor: '#C7D3CF', floorY: 140,
    draw: () => (
      <G>
        {shadow(100, 146, 70)}
        <Rect x={50} y={50} width={100} height={70} rx={6} fill="#3A3D42" />
        <Rect x={56} y={56} width={88} height={58} rx={2} fill="#E9B95C" />
        <Path d="M56 100 Q80 84 100 96 T144 92 V114 H56 Z" fill="#C9674A" />
        <Path d="M36 120 H164 L158 134 H42 Z" fill="#B9BEC3" />
        <Rect x={88} y={122} width={24} height={4} rx={2} fill="#8D9298" />
      </G>
    ),
  },
  headphones: {
    wall: '#F2E4E4', floor: '#DDC6C6', floorY: 150,
    draw: () => (
      <G>
        {shadow(100, 156, 50)}
        <Path d="M56 112 V96 A44 44 0 0 1 144 96 V112" stroke="#2F2C3A" strokeWidth={9} fill="none" strokeLinecap="round" />
        <Rect x={44} y={100} width={26} height={44} rx={10} fill="#8A4B2A" />
        <Rect x={130} y={100} width={26} height={44} rx={10} fill="#8A4B2A" />
        <Rect x={64} y={106} width={10} height={32} rx={4} fill="#2F2C3A" />
        <Rect x={126} y={106} width={10} height={32} rx={4} fill="#2F2C3A" />
      </G>
    ),
  },
  coffeeMachine: {
    wall: '#EFE4D6', floor: '#D6C2A7', floorY: 146,
    draw: () => (
      <G>
        {shadow(100, 150, 46)}
        <Rect x={62} y={36} width={76} height={110} rx={8} fill="#33363D" />
        <Rect x={70} y={46} width={60} height={22} rx={4} fill="#5A5F68" />
        <Circle cx={84} cy={57} r={4} fill="#E9B95C" />
        <Circle cx={100} cy={57} r={4} fill="#9CC3D5" />
        <Rect x={84} y={74} width={32} height={10} rx={3} fill="#1F2126" />
        <Rect x={68} y={84} width={64} height={46} fill="#26282D" />
        <Rect x={88} y={104} width={24} height={22} rx={3} fill="#FFFFFF" />
        <Rect x={68} y={130} width={64} height={8} fill="#4A4F58" />
      </G>
    ),
  },
  fan: {
    wall: '#E4EEF0', floor: '#C3D6DA', floorY: 152,
    draw: () => (
      <G>
        {shadow(100, 158, 34)}
        <Rect x={96} y={100} width={8} height={48} fill="#9BA6AC" />
        <Ellipse cx={100} cy={152} rx={28} ry={7} fill="#9BA6AC" />
        <Circle cx={100} cy={74} r={44} fill="#FFFFFF" stroke="#9BA6AC" strokeWidth={4} />
        <Path d="M100 74 Q86 40 104 38 Q114 54 100 74 Z M100 74 Q132 62 132 82 Q116 90 100 74 Z M100 74 Q86 104 72 92 Q78 76 100 74 Z" fill="#5FA08A" />
        <Circle cx={100} cy={74} r={7} fill="#33363D" />
      </G>
    ),
  },
  wardrobe: {
    wall: '#EFE8DD', floor: '#D5C6AE', floorY: 156,
    draw: () => (
      <G>
        {shadow(100, 160, 54)}
        <Rect x={50} y={20} width={100} height={136} rx={4} fill="#C99A6B" />
        <Rect x={56} y={26} width={42} height={124} rx={2} fill="#D8AE80" />
        <Rect x={102} y={26} width={42} height={124} rx={2} fill="#D8AE80" />
        <Circle cx={93} cy={88} r={3} fill="#6E472B" />
        <Circle cx={107} cy={88} r={3} fill="#6E472B" />
        <Rect x={56} y={150} width={8} height={8} fill="#6E472B" />
        <Rect x={136} y={150} width={8} height={8} fill="#6E472B" />
      </G>
    ),
  },
  // ---------- store art ----------
  cake: {
    wall: '#F3DCDC', floor: '#E9C2C2', floorY: 150,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={146} rx={62} ry={10} fill="#E6ECEF" />
        <Rect x={94} y={146} width={12} height={10} fill="#C9D5DA" />
        <Rect x={50} y={100} width={100} height={44} rx={4} fill="#8C4A2F" />
        <Rect x={50} y={80} width={100} height={26} rx={6} fill="#FBF3E6" />
        <Path d="M50 104 L58 98 L66 104 L74 98 L82 104 L90 98 L98 104 L106 98 L114 104 L122 98 L130 104 L138 98 L146 104 L150 100 V108 H50 Z" fill="#FBF3E6" />
        {[66, 88, 110, 132].map((x) => (
          <G key={x}>
            <Path d={`M${x} 70 Q${x + 2} 58 ${x + 8} 54`} stroke="#4E8A5A" strokeWidth={2.5} fill="none" />
            <Circle cx={x} cy={74} r={9} fill="#C8263A" />
          </G>
        ))}
      </G>
    ),
  },
  cakeChoc: {
    wall: '#EDE0D6', floor: '#D9C3B3', floorY: 150,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={146} rx={62} ry={10} fill="#F4F1EC" />
        <Rect x={50} y={88} width={100} height={56} rx={6} fill="#5A3324" />
        <Rect x={50} y={110} width={100} height={6} fill="#E9B95C" />
        <Path d="M50 92 Q50 84 58 84 H142 Q150 84 150 92 V98 Q144 106 138 98 Q130 108 122 98 Q114 106 106 98 Q98 108 90 98 Q82 106 74 98 Q66 108 58 98 Q54 104 50 98 Z" fill="#3E2016" />
        <Circle cx={80} cy={80} r={6} fill="#F4F1EC" />
        <Circle cx={100} cy={78} r={6} fill="#F4F1EC" />
        <Circle cx={120} cy={80} r={6} fill="#F4F1EC" />
      </G>
    ),
  },
  dateCake: {
    wall: '#F1E5D3', floor: '#DCC6A6', floorY: 150,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={146} rx={62} ry={10} fill="#FFFFFF" />
        <Path d="M46 140 V110 Q46 90 100 90 Q154 90 154 110 V140 Z" fill="#B8763E" />
        <Path d="M46 110 Q46 92 100 92 Q154 92 154 110 Q154 118 100 118 Q46 118 46 110 Z" fill="#CC8B4E" />
        {[70, 88, 106, 124].map((x) => (
          <Ellipse key={x} cx={x + 4} cy={105} rx={7} ry={4} fill="#5A2E1A" />
        ))}
      </G>
    ),
  },
  bread: {
    wall: '#F3E3C4', floor: '#D9AE6E', floorY: 128,
    draw: () => (
      <G>
        <Rect x={30} y={128} width={140} height={12} rx={3} fill="#A9773F" />
        <Path d="M40 126 Q40 84 100 84 Q160 84 160 126 Z" fill="#D98E3E" />
        <Path d="M64 104 L74 94 M88 100 L98 90 M112 100 L122 90 M134 104 L142 96" stroke="#F3D39A" strokeWidth={5} strokeLinecap="round" />
        <Path d="M40 126 H160" stroke="#B36F2D" strokeWidth={3} />
      </G>
    ),
  },
  rolls: {
    wall: '#F5E9D2', floor: '#DCC092', floorY: 140,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={140} rx={70} ry={12} fill="#C9A06A" />
        {[[66, 118], [100, 112], [134, 118], [82, 132], [118, 132]].map(([x, y]) => (
          <G key={`${x}-${y}`}>
            <Ellipse cx={x} cy={y} rx={22} ry={12} fill="#E0A55A" />
            <Path d={`M${x - 10} ${y - 2} Q${x} ${y - 8} ${x + 10} ${y - 2}`} stroke="#F6D7A0" strokeWidth={3} fill="none" />
          </G>
        ))}
      </G>
    ),
  },
  croissant: {
    wall: '#F6EBD9', floor: '#E3CBA2', floorY: 140,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={142} rx={60} ry={10} fill="#FFFFFF" />
        <Path d="M42 128 Q52 84 100 82 Q148 84 158 128 Q140 112 130 120 Q118 102 100 104 Q82 102 70 120 Q60 112 42 128 Z" fill="#D9923E" />
        <Path d="M70 120 Q76 100 88 96 M100 104 V84 M130 120 Q124 100 112 96" stroke="#B36F2D" strokeWidth={3} fill="none" />
      </G>
    ),
  },
  coffee: {
    wall: '#E7DFD6', floor: '#B98E6B', floorY: 146,
    draw: () => (
      <G>
        <Path d="M86 52 Q80 42 88 34 M100 52 Q94 40 102 30 M114 52 Q108 42 116 34" stroke="#FFFFFF" strokeWidth={3} fill="none" strokeLinecap="round" />
        <Ellipse cx={100} cy={142} rx={52} ry={10} fill="#F4F1EC" />
        <Path d="M64 70 H136 Q136 136 100 136 Q64 136 64 70 Z" fill="#2E6B6B" />
        <Ellipse cx={100} cy={70} rx={36} ry={8} fill="#5A3324" />
        <Path d="M94 68 Q100 62 106 68 Q100 74 94 68 Z" fill="#F4E3CF" />
        <Path d="M136 82 Q154 82 152 98 Q150 112 132 110" stroke="#2E6B6B" strokeWidth={6} fill="none" />
      </G>
    ),
  },
  latte: {
    wall: '#EFE3D3', floor: '#C9A57F', floorY: 150,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={150} rx={40} ry={7} fill="#000" opacity={0.1} />
        <Path d="M72 46 H128 L122 148 H78 Z" fill="#FFFFFF" opacity={0.75} />
        <Path d="M75 96 H125 L122 148 H78 Z" fill="#B9825A" />
        <Path d="M74 70 H126 L125 96 H75 Z" fill="#E8D2B8" />
        <Path d="M73 56 H127 L126 70 H74 Z" fill="#FBF6EE" />
      </G>
    ),
  },
  icedDrink: {
    wall: '#E3ECEA', floor: '#B7CCC6', floorY: 150,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={150} rx={40} ry={7} fill="#000" opacity={0.1} />
        <Rect x={108} y={20} width={6} height={60} rx={3} fill="#8A4B2A" transform="rotate(12 111 50)" />
        <Path d="M70 48 H130 L122 150 H78 Z" fill="#FFFFFF" opacity={0.7} />
        <Path d="M73 76 H127 L122 150 H78 Z" fill="#8A5A3B" />
        <Rect x={82} y={80} width={16} height={16} rx={3} fill="#E9F3F5" transform="rotate(-10 90 88)" />
        <Rect x={102} y={92} width={16} height={16} rx={3} fill="#E9F3F5" transform="rotate(14 110 100)" />
        <Rect x={86} y={104} width={14} height={14} rx={3} fill="#E9F3F5" />
      </G>
    ),
  },
  dallah: {
    wall: '#F1E8D6', floor: '#CDB58C', floorY: 150,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={152} rx={50} ry={7} fill="#000" opacity={0.1} />
        <Path d="M76 150 Q70 118 86 104 L90 72 H110 L114 104 Q130 118 124 150 Z" fill="#D4A73C" />
        <Path d="M86 72 Q100 50 114 72 Z" fill="#E4BF5C" />
        <Circle cx={100} cy={52} r={6} fill="#D4A73C" />
        <Path d="M88 96 Q60 70 40 74 Q60 84 80 110" stroke="#D4A73C" strokeWidth={6} fill="none" />
        <Path d="M116 84 Q140 90 132 128" stroke="#B88E2E" strokeWidth={6} fill="none" />
        <Rect x={150} y={124} width={20} height={26} rx={3} fill="#FFFFFF" />
      </G>
    ),
  },
  tea: {
    wall: '#F3E6DA', floor: '#C9A487', floorY: 150,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={148} rx={40} ry={8} fill="#F4F1EC" />
        <Path d="M78 70 Q74 100 84 120 Q78 134 82 144 H118 Q122 134 116 120 Q126 100 122 70 Z" fill="#FFFFFF" opacity={0.75} />
        <Path d="M80 88 Q78 104 86 120 Q80 132 84 142 H116 Q120 132 114 120 Q122 104 120 88 Z" fill="#B5462A" />
        <Path d="M120 72 L138 62" stroke="#5E8C7A" strokeWidth={4} strokeLinecap="round" />
      </G>
    ),
  },
  cookies: {
    wall: '#F2E7DA', floor: '#D7BD9B', floorY: 146,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={136} rx={70} ry={14} fill="#FFFFFF" />
        {[[70, 120], [104, 114], [136, 122], [90, 134], [122, 136]].map(([x, y]) => (
          <G key={`${x}-${y}`}>
            <Circle cx={x} cy={y} r={17} fill="#C98B4B" />
            <Circle cx={x - 5} cy={y - 4} r={3} fill="#4A2A1A" />
            <Circle cx={x + 6} cy={y + 2} r={3} fill="#4A2A1A" />
            <Circle cx={x} cy={y + 8} r={2.5} fill="#4A2A1A" />
          </G>
        ))}
      </G>
    ),
  },
  manakish: {
    wall: '#EFE9D7', floor: '#CDB991', floorY: 146,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={128} rx={66} ry={26} fill="#E2B16A" />
        <Ellipse cx={100} cy={124} rx={56} ry={20} fill="#7C8A3A" />
        {[[80, 118], [96, 126], [114, 116], [124, 128], [88, 132], [106, 132], [70, 126], [132, 120]].map(([x, y]) => (
          <Circle key={`${x}-${y}`} cx={x} cy={y} r={2.5} fill="#C9D27A" />
        ))}
      </G>
    ),
  },
  brownie: {
    wall: '#EEE3DA', floor: '#C8AD96', floorY: 146,
    draw: () => (
      <G>
        <Rect x={36} y={124} width={128} height={14} rx={7} fill="#FFFFFF" />
        <Rect x={50} y={92} width={46} height={34} rx={4} fill="#4A2A1A" />
        <Rect x={104} y={92} width={46} height={34} rx={4} fill="#4A2A1A" />
        <Rect x={77} y={68} width={46} height={30} rx={4} fill="#5A3324" />
        <Path d="M54 98 H92 M108 98 H146 M81 74 H119" stroke="#6E4330" strokeWidth={3} />
      </G>
    ),
  },
  espresso: {
    wall: '#E6DED3', floor: '#A9826A', floorY: 146,
    draw: () => (
      <G>
        <Ellipse cx={100} cy={140} rx={40} ry={8} fill="#F4F1EC" />
        <Path d="M76 98 H124 Q124 134 100 134 Q76 134 76 98 Z" fill="#FFFFFF" />
        <Ellipse cx={100} cy={98} rx={24} ry={5} fill="#5A3324" />
        <Path d="M124 104 Q136 104 134 114 Q132 122 120 122" stroke="#FFFFFF" strokeWidth={5} fill="none" />
        <Path d="M94 86 Q90 78 96 72 M106 86 Q102 78 108 72" stroke="#FFFFFF" strokeWidth={3} fill="none" strokeLinecap="round" />
      </G>
    ),
  },
  barberChair: {
    wall: '#D9E4E4', floor: '#BACACA', floorY: 150,
    draw: () => (
      <G>
        <Path d="M14 70 L48 30 M24 88 L66 40" stroke="#FFFFFF" strokeWidth={4} opacity={0.6} />
        <Rect x={150} y={0} width={18} height={80} fill="#FFFFFF" />
        <Path d="M150 6 L168 0 V10 L150 22 Z M150 34 L168 22 V38 L150 50 Z M150 62 L168 50 V66 L150 78 Z" fill="#C8263A" />
        <Path d="M150 20 L168 10 V22 L150 34 Z M150 48 L168 38 V50 L150 62 Z" fill="#2E58A6" />
        <Rect x={146} y={80} width={26} height={8} rx={3} fill="#8A9696" />
        <Rect x={78} y={14} width={44} height={18} rx={8} fill="#7A3027" />
        <Rect x={72} y={34} width={56} height={60} rx={10} fill="#8A3A30" />
        <Rect x={64} y={92} width={72} height={28} rx={10} fill="#8A3A30" />
        <Rect x={56} y={78} width={22} height={8} rx={4} fill="#5A2520" />
        <Rect x={122} y={78} width={22} height={8} rx={4} fill="#5A2520" />
        <Rect x={94} y={120} width={12} height={26} fill="#8A9696" />
        <Rect x={0} y={146} width={200} height={6} fill="#A9B8B8" />
      </G>
    ),
  },
  scissors: {
    wall: '#E1E9EA', floor: '#C3D2D4', floorY: 160,
    draw: () => (
      <G>
        <Line x1={70} y1={56} x2={128} y2={132} stroke="#8A9696" strokeWidth={8} strokeLinecap="round" />
        <Line x1={130} y1={56} x2={72} y2={132} stroke="#A9B4B4" strokeWidth={8} strokeLinecap="round" />
        <Circle cx={66} cy={144} r={14} stroke="#8A3A30" strokeWidth={7} fill="none" />
        <Circle cx={134} cy={144} r={14} stroke="#8A3A30" strokeWidth={7} fill="none" />
        <Circle cx={100} cy={94} r={5} fill="#33363D" />
      </G>
    ),
  },
  razor: {
    wall: '#E7E3DD', floor: '#C9C1B4', floorY: 160,
    draw: () => (
      <G>
        <Rect x={60} y={60} width={80} height={22} rx={6} fill="#B9C2C4" />
        <Rect x={64} y={64} width={72} height={6} rx={2} fill="#8A9696" />
        <Rect x={94} y={82} width={12} height={74} rx={6} fill="#8A3A30" />
        <Rect x={92} y={110} width={16} height={4} fill="#5A2520" />
        <Rect x={92} y={124} width={16} height={4} fill="#5A2520" />
      </G>
    ),
  },
  comb: {
    wall: '#EAE3EE', floor: '#CFC3D8', floorY: 160,
    draw: () => (
      <G>
        <Rect x={40} y={70} width={120} height={20} rx={6} fill="#2F2C3A" />
        {Array.from({ length: 14 }).map((_, i) => (
          <Rect key={i} x={46 + i * 8} y={88} width={4} height={34} rx={2} fill="#2F2C3A" />
        ))}
        <Circle cx={150} cy={140} r={12} fill="#E9B95C" />
        <Circle cx={128} cy={146} r={8} fill="#5FA08A" />
      </G>
    ),
  },
};

export const ITEM_ART = [
  'sofa', 'bike', 'phone', 'fridge', 'deskChair', 'controller', 'tv', 'table', 'lamp', 'guitar',
  'stroller', 'washer', 'microwave', 'bookshelf', 'camera', 'laptop', 'headphones', 'coffeeMachine', 'fan', 'wardrobe',
];
export const STORE_ART = [
  'cake', 'cakeChoc', 'dateCake', 'bread', 'rolls', 'croissant', 'coffee', 'latte', 'icedDrink', 'dallah', 'tea',
  'cookies', 'manakish', 'brownie', 'espresso', 'scissors', 'razor', 'comb', 'barberChair',
];

export function hasArt(name: string) {
  return !!SCENES[name];
}

export function Art({ name, width, height, meet }: { name: string; width: number | string; height: number | string; meet?: boolean }) {
  const s = SCENES[name] || SCENES.sofa;
  const fy = s.floorY ?? 150;
  return (
    <Svg width={width as any} height={height as any} viewBox="0 0 200 200" preserveAspectRatio={meet ? "xMidYMid meet" : "xMidYMid slice"}>
      <Rect x={-200} y={-200} width={600} height={600} fill={s.wall} />
      <Rect x={-200} y={fy} width={600} height={400} fill={s.floor} />
      {s.draw()}
    </Svg>
  );
}

export default Art;

// keep Polygon referenced for future art without lint noise
void Polygon;
