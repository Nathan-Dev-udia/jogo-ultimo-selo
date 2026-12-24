import * as THREE from 'three';

/**
 * Folhagem viva: grama, flores, arbustos e árvores balançam com o vento, abrem caminho para o
 * herói e chacoalham com os golpes.
 *
 * É feito no vertex shader, então as peças continuam juntas no StaticBatcher (nenhuma chamada
 * de desenho a mais). Cada golpe vira um "impacto" com posição, raio, direção e idade.
 */
const MAX_IMPACTS = 8;
/** Depois deste tempo o tremor já sumiu. */
const IMPACT_LIFE = 1.4;

export class FoliageMotion {
  private readonly time = { value: 0 };
  private readonly hero = { value: new THREE.Vector3(0, 0, 9999) };
  /** x, z, idade, raio */
  private readonly impA = { value: Array.from({ length: MAX_IMPACTS }, () => new THREE.Vector4(0, 0, 99, 1)) };
  /** direção x/z (zero = espalha do centro para fora), força */
  private readonly impB = { value: Array.from({ length: MAX_IMPACTS }, () => new THREE.Vector3()) };
  private next = 0;

  /**
   * flex: quantos metros o topo anda por metro de altura.
   * low: planta rasteira (dobra para o lado do herói e deita com o golpe).
   */
  public attach(mat: THREE.Material, flex: number, low: boolean): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uFolTime = this.time;
      shader.uniforms.uFolHero = this.hero;
      shader.uniforms.uFolA = this.impA;
      shader.uniforms.uFolB = this.impB;
      shader.uniforms.uFolFlex = { value: flex };
      shader.uniforms.uFolLow = { value: low ? 1 : 0 };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uFolTime;
          uniform vec3 uFolHero;
          uniform vec4 uFolA[${MAX_IMPACTS}];
          uniform vec3 uFolB[${MAX_IMPACTS}];
          uniform float uFolFlex;
          uniform float uFolLow;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            // A geometria da fase já está em coordenadas de mundo
            float h = transformed.y;
            if (uFolLow > 0.5) h = min(h > 1.79 ? h - 1.8 : h, 0.5);
            h = clamp(h, 0.0, 4.0);
            vec2 p = transformed.xz;
            vec2 off = vec2(sin(uFolTime * 1.7 + p.x * 0.45 + p.y * 0.25), cos(uFolTime * 1.2 + p.y * 0.4)) * mix(0.12, 0.3, uFolLow);
            for (int i = 0; i < ${MAX_IMPACTS}; i++) {
              vec4 a = uFolA[i];
              if (a.z > ${IMPACT_LIFE.toFixed(1)}) continue;
              vec2 away = p - a.xy;
              float d = length(away);
              float fall = 1.0 - smoothstep(a.w * 0.55, a.w, d);
              vec3 b = uFolB[i];
              vec2 dir = dot(b.xy, b.xy) > 0.01 ? b.xy : away / max(d, 0.6);
              off += dir * (b.z * fall * exp(-a.z * 4.0) * cos(a.z * 21.0));
            }
            if (uFolLow > 0.5) {
              vec2 away = p - uFolHero.xz;
              float d = length(away);
              off += away / max(d, 0.2) * (1.0 - smoothstep(0.25, 1.0, d)) * 1.1;
            }
            float len = length(off);
            if (len > 1.5) off *= 1.5 / len;
            transformed.xz += off * h * uFolFlex;
            if (uFolLow > 0.5) transformed.y -= min(len, 1.5) * h * 0.35;
          }`,
        );
    };
  }

  public impact(x: number, z: number, radius: number, strength: number, dir?: THREE.Vector3): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX_IMPACTS;
    this.impA.value[i].set(x, z, 0, radius);
    this.impB.value[i].set(dir?.x ?? 0, dir?.z ?? 0, strength);
  }

  public update(dt: number, elapsed: number, hero: THREE.Vector3): void {
    this.time.value = elapsed;
    this.hero.value.copy(hero);
    for (const a of this.impA.value) a.z += dt;
  }
}
