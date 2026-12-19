import vitals from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";
const config = [...vitals, ...ts];
export default config;
