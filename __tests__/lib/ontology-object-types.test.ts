import { getSchema, resetSchemaCache, validateSchema } from '@/lib/ontology/schema'

/** validateSchema 단위 테스트용 최소 유효 스키마 */
function minimalRaw(): Record<string, unknown> {
  return {
    facility_filter: '청년센터',
    facility_filters: ['청년센터'],
    sample_domains: {
      traffic: {
        name: '교통안전',
        relation: '교통위험',
        metrics: [
          { key: 'fatalities', label: '사망', aggregate: 'sum' },
          { key: 'injuries', label: '부상', aggregate: 'sum' },
        ],
      },
    },
    actions: {},
    keyword_mapping: {},
    object_types: {
      시군: { label: '시군', icon: 'map-pin' },
      청년인구: { label: '청년인구', icon: 'users' },
      사업체: { label: '사업체', icon: 'briefcase' },
      청년센터: { label: '청년센터', icon: 'building' },
      교통안전: { label: '교통안전', icon: 'alert-triangle' },
    },
  }
}

describe('object_types 로더 검증', () => {
  it('object_types 섹션이 없으면 오류를 던진다', () => {
    const raw = minimalRaw()
    delete raw.object_types
    expect(() => validateSchema(raw)).toThrow(/object_types/)
  })

  it('잘못된 properties.type 값을 거부한다', () => {
    const raw = minimalRaw()
    ;(raw.object_types as Record<string, unknown>)['시군'] = {
      label: '시군',
      icon: 'map-pin',
      properties: [{ key: 'pop', label: '인구', type: 'date' }],
    }
    expect(() => validateSchema(raw)).toThrow(/number.*string|string.*number/)
  })

  it('label/icon 누락을 거부한다', () => {
    const raw = minimalRaw()
    ;(raw.object_types as Record<string, unknown>)['시군'] = { label: '시군' }
    expect(() => validateSchema(raw)).toThrow(/icon/)
  })

  it('metrics에서 properties를 자동 파생한다 (같은 이름 도메인)', () => {
    const schema = validateSchema(minimalRaw())
    expect(schema.object_types['교통안전'].properties).toEqual([
      { key: 'fatalities', label: '사망', type: 'number' },
      { key: 'injuries', label: '부상', type: 'number' },
    ])
  })

  it('명시된 properties가 있으면 파생하지 않는다', () => {
    const raw = minimalRaw()
    ;(raw.object_types as Record<string, unknown>)['교통안전'] = {
      label: '교통안전',
      icon: 'alert-triangle',
      properties: [{ key: 'custom', label: '커스텀', type: 'string' }],
    }
    const schema = validateSchema(raw)
    expect(schema.object_types['교통안전'].properties).toEqual([
      { key: 'custom', label: '커스텀', type: 'string' },
    ])
  })

  it('대응 도메인이 없으면 빈 배열로 둔다', () => {
    const schema = validateSchema(minimalRaw())
    expect(schema.object_types['청년센터'].properties).toEqual([])
  })
})

describe('obj_type 드리프트 방지 (실제 YAML 기준)', () => {
  it('core.ts가 생성 가능한 모든 obj_type이 object_types에 선언되어 있다', () => {
    resetSchemaCache()
    const schema = getSchema()
    // core.ts 하드코딩 3종(lib/ontology/core.ts:364,383,396) + 시설 + 도메인
    const producible = new Set<string>([
      '시군',
      '청년인구',
      '사업체',
      ...schema.facility_filters,
      ...Object.values(schema.sample_domains).map(d => d.name),
    ])
    const declared = new Set(Object.keys(schema.object_types))
    const missing = [...producible].filter(t => !declared.has(t))
    expect(missing).toEqual([])
  })

  it('실제 YAML의 도메인 13종은 metrics에서 파생된 number 속성을 가진다', () => {
    resetSchemaCache()
    const schema = getSchema()
    for (const domain of Object.values(schema.sample_domains)) {
      if (!domain.metrics?.length) continue
      const props = schema.object_types[domain.name].properties
      expect(props.map(p => p.key)).toEqual(domain.metrics.map(m => m.key))
      expect(props.every(p => p.type === 'number')).toBe(true)
    }
  })
})
