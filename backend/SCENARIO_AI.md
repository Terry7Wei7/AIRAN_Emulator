# AI simulation scenarios

UI: Topology settings → Simulation → Scenario Management → AI 情境生成／情境範本.
Describe time, automatic UE count changes, movement, speed and per-UE DL/UL demand.
OpenAI generates a preview; the user separately chooses Apply and/or Save template.
Manual UE behavior/route assignments remain; the population curve controls only
automatic UEs, so manual UEs add to the displayed count. Route coordinates are
normalized and scaled when applying in another field. Existing manual routes
are preserved; the template's first route becomes the global default. Other
generated routes are available for assigning to individual UEs in the existing
route editor. The template does not generate or deploy RUs, walls or xApps.

Saved templates live in the new scenario_templates table, independently of
saved_scenes. Existing spring.jpa.hibernate.ddl-auto=update creates the table on
backend startup. Applying updates the current editor; save the scene afterward
to retain those settings with the scene. A/B templates can be selected from any
scene. Saving a template creates a new row, including when the name is reused.
No template is automatically applied merely by selecting a scene.

## Enable OpenAI generation

The server calls OpenAI Responses API with strict JSON Schema structured output,
store=false, no tools, a 90 second timeout, and independent parameter validation.
Defaults: https://api.openai.com/v1/responses and gpt-4o-mini. Model can be changed
with SCENARIO_AI_MODEL to another model supporting Responses structured outputs.
Only the entered scenario description is sent, not the database/credentials/map.
API key stays on the backend; never put it in REACT_APP_* or frontend source.

Build and start (stop the existing backend first; keep any existing required
Sionna/O1 environment settings when restarting):

```bash
cd /home/k200/terry/AIRAN_Emulator
mvn -f backend/pom.xml -DskipTests package
read -rsp 'OpenAI API key: ' OPENAI_API_KEY; echo
export OPENAI_API_KEY
java -jar backend/target/digital-twin-1.0.0.jar
```

For persistent local setup, Spring also imports the optional private properties
file `${user.home}/terry/.airan-private/openai.properties`. Override its path with
`AIRAN_PRIVATE_CONFIG`. This file is outside the repository; its parent directory
must be mode 0700 and the file mode 0600. Set `scenario.ai.api-key` in that file.
Both Maven startup and JAR startup load it. The private property overrides the
OPENAI_API_KEY fallback; update/remove it when rotating to an environment-only
configuration. Never copy the private file into the repository or frontend.

Do not commit the API key. No key means AI generation is disabled, while manual
capture, database template saving, preview and apply remain usable. API errors,
refusals, incomplete results and invalid values do not apply or save a scenario.
A real OpenAI request requires a valid API key and API account access; unit tests
mock the provider and do not spend API credits.

## HTTP endpoints

- GET /api/scenario-templates/status: configured flag only
- POST /api/scenario-templates/generate: {"prompt":"..."} → validated config
- GET /api/scenario-templates: global saved template list
- POST /api/scenario-templates: {"name":"情境A","description":"...","config":{...}}
- DELETE /api/scenario-templates/{id}: delete selected template only

Template config: duration seconds (1..86400), speed km/h (0..500), mode
random|static|route, a3Offset dB (0..30), timeToTrigger ms (0..10000), dlDemand and
ulDemand Mbps (0..10000), timeline [{t,count}] starting at t=0 and strictly
increasing to <=duration (count 0..512), routes [{name,points:[{x,y}]}] with
normalized coordinates 0..1 and at least 2 points. Route mode requires a route.

Official reference: https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses

## Use Llama 4 Scout through vLLM

Set these on the Emulator backend once the model service is ready.

```bash
export SCENARIO_AI_PROVIDER=vllm
export SCENARIO_AI_VLLM_ENDPOINT=http://127.0.0.1:8000/v1/chat/completions
export SCENARIO_AI_VLLM_MODEL=llama-4-scout
```

The endpoint above assumes the backend runs on the AI host or reaches it
through an SSH tunnel. If vLLM uses bearer authentication, set
`SCENARIO_AI_VLLM_API_KEY` on the backend. The Chat Completions request uses
the same structured output schema and backend validation as the Responses API.
The backend's Hugging Face credentials and the vLLM API key are independent.

Run the initial Traditional Chinese baseline against the Emulator backend.

```bash
python3 backend/tools/scenario-ai/evaluate.py \
  http://127.0.0.1:8080/api/scenario-templates/generate
```

For a protected backend, supply the current admin session ID and CSRF token
through `SCENARIO_EVAL_SESSION` and `SCENARIO_EVAL_CSRF_TOKEN`. The seed cases
check explicit expectations and report differences by field. Keep these cases
out of the LoRA training dataset.
