import { propsToJsonb, jsonbToProps } from '@/lib/ontology/props-jsonb'

describe('propsToJsonb', () => {
  it('키=값;키=값 문자열을 객체로 파싱한다', () => {
    expect(propsToJsonb('pop=1234;name=창원시')).toEqual({ pop: 1234, name: '창원시' })
  })

  it('빈 문자열은 빈 객체를 반환한다', () => {
    expect(propsToJsonb('')).toEqual({})
  })

  it('숫자로 보이는 값은 number로 변환한다', () => {
    const out = propsToJsonb('a=3.14;b=abc;c=')
    expect(out).toEqual({ a: 3.14, b: 'abc', c: '' })
  })
})

describe('jsonbToProps', () => {
  it('객체를 키=값;키=값 문자열로 직렬화한다', () => {
    expect(jsonbToProps({ pop: 1234, name: '창원시' })).toBe('pop=1234;name=창원시')
  })

  it('빈 객체는 빈 문자열을 반환한다', () => {
    expect(jsonbToProps({})).toBe('')
  })

  it('propsToJsonb와 왕복 시 동일한 객체를 복원한다', () => {
    const original = { fatalities: 12, injuries: 340, note: '기준연도 2025' }
    expect(propsToJsonb(jsonbToProps(original))).toEqual(original)
  })

  it("값에 ';'가 포함되면 오류를 던진다", () => {
    expect(() => jsonbToProps({ a: 'x;y' })).toThrow(/';' 또는 '='/)
  })

  it("값에 '='가 포함되면 오류를 던진다", () => {
    expect(() => jsonbToProps({ a: 'x=y' })).toThrow(/';' 또는 '='/)
  })

  it("키에 ';' 또는 '='가 포함되면 오류를 던진다", () => {
    expect(() => jsonbToProps({ 'a=b': 1 })).toThrow()
    expect(() => jsonbToProps({ 'a;b': 1 })).toThrow()
  })

  it('null/undefined 값은 빈 문자열로 직렬화한다', () => {
    expect(jsonbToProps({ a: null, b: undefined } as Record<string, unknown>)).toBe('a=;b=')
  })

  it('객체 또는 배열 값은 오류를 던진다', () => {
    expect(() => jsonbToProps({ a: { x: 1 } })).toThrow()
    expect(() => jsonbToProps({ a: [1, 2] })).toThrow()
  })
})
