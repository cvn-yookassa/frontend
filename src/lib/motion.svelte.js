import { MediaQuery } from "svelte/reactivity";
import { cubicOut } from "svelte/easing";

// Every transition goes through ms(): reduced motion turns durations into zero.
const reduce = new MediaQuery("(prefers-reduced-motion: reduce)", true);
export const ms = (duration) => (reduce.current ? 0 : duration);
export const enter = () => ({ y: 8, duration: ms(180), easing: cubicOut });
export const soft = () => ({ duration: ms(140) });
export const tween = () => ({ duration: ms(450), easing: cubicOut });
