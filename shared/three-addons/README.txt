three.js r170 add-ons (MIT, see LICENSE.txt), for the shared /shared/three.module.min.js.
Use with an import map:
<script type="importmap">{"imports":{"three":"/shared/three.module.min.js"}}</script>
then: import { EffectComposer } from "/shared/three-addons/postprocessing/EffectComposer.js";
