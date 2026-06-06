import type { Staff, TimeSlot, PastReservation, User, Venue } from '@/types';

export { menus } from '@/data/salonMenu';

/** Trimming Salon GIA（ジア）／吹田市五月が丘南（2026.6.1 NEW OPEN・PRICE LIST 準拠） */
export const store = {
  name: 'Trimming Salon GIA（ジア）',
  tel: '070-3669-7725',
  postalCode: '〒565-0832',
  addressLine: '大阪府吹田市五月が丘南28-24',
  openTime: '10:00',
  closeTime: '18:00',
  parkingNote: '施術中はお電話に出られない場合があります。留守番電話にご用件をお願いいたします。ご予約は公式LINEよりお気軽にお問い合わせください。',
  hoursLines: ['営業時間 : 10:00 – 18:00（土曜 9:00〜）', 'ご予約終了次第閉店', '定休日 : 木曜・日曜'] as const,
  holiday: '木曜・日曜',
  instagram: '@GIA.DOGSALON',
};

export const venues: Venue[] = [
  {
    id: 'venue-gia-suita',
    name: store.name,
    addressLines: [store.postalCode, store.addressLine],
    imageUrl: 'https://images.unsplash.com/photo-1548199973-03cce0bbc87b?auto=format&fit=crop&w=1200&q=80',
  },
];

export const staffList: Staff[] = [
  {
    id: 'staff-00',
    name: '指名なし',
    furigana: 'しめいなし',
    role: 'おまかせ',
    initial: '？',
    avatarColor: '#9ca3af',
  },
];

export function generateTimeSlots(unavailableTimes: string[] = [], date?: string): TimeSlot[] {
  const isSaturday = date ? new Date(date).getDay() === 6 : false;
  const startHour = isSaturday ? 9 : 10;
  const slots: TimeSlot[] = [];
  for (let hour = startHour; hour <= 18; hour += 1) {
    for (const min of [0, 30]) {
      if (hour === 18 && min === 30) break;
      const time = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      slots.push({ time, available: !unavailableTimes.includes(time) });
    }
  }
  return slots;
}

export const unavailableSlots: Record<string, string[]> = {
  'staff-00': ['11:30', '14:00', '16:30'],
};

export const pastReservations: PastReservation[] = [
  {
    id: 'res-001',
    date: '2026-06-10',
    time: '11:00',
    menuName: 'トイプードル カットコース',
    staffName: '指名なし',
    price: 11000,
    status: 'upcoming',
  },
  {
    id: 'res-002',
    date: '2026-06-03',
    time: '14:30',
    menuName: 'マルチーズ シャンプーコース',
    staffName: '指名なし',
    price: 5500,
    status: 'completed',
  },
];

export const currentUser: User = {
  id: 'user-001',
  name: '山田 太郎',
  memberNumber: '0000000001',
  points: 120,
  rank: 'STANDARD',
  visitCount: 3,
};
