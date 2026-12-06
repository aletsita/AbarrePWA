import type { Role } from '../data/models';

// Qué secciones del panel ve cada rol. Son las mismas reglas que revisa la API (AbarreAPI/README.md):
// aquí solo se ocultan menús y pantallas; quien decide es el servidor.
//   Dueño       todo
//   Cajero      todo menos Inventario y Configuración (datos de la tienda, ticket y usuarios son del dueño)
//   Inventario  solo Inventario
export type Section =
  | 'caja'
  | 'pedidos'
  | 'venta-completada'
  | 'inventario'
  | 'ventas'
  | 'clientes'
  | 'corte'
  | 'dispositivos'
  | 'configuracion';

const ALL: Section[] = ['caja', 'pedidos', 'venta-completada', 'inventario', 'ventas', 'clientes', 'corte', 'dispositivos', 'configuracion'];

const SECTIONS: Record<Role, Section[]> = {
  Dueño: ALL,
  Cajero: ALL.filter((s) => s !== 'inventario' && s !== 'configuracion'),
  Inventario: ['inventario'],
};

export function sectionsFor(role: Role | undefined): Section[] {
  return role ? (SECTIONS[role] ?? []) : [];
}

export const canSee = (role: Role | undefined, section: Section) => sectionsFor(role).includes(section);

// Primera pantalla de cada rol al entrar
export function homeFor(role: Role | undefined): string {
  const [first] = sectionsFor(role);
  return first ? `/panel/${first}` : '/panel/login';
}

// Usuarios y roles: solo el dueño
export const canManageUsers = (role: Role | undefined) => role === 'Dueño';

// Cobrar, turnos, pedidos y celulares que mandan productos a la caja: Dueño y Cajero
export const isRegisterRole = (role: Role | undefined) => role === 'Dueño' || role === 'Cajero';
