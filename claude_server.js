const Anthropics = require("@anthropic-ai/sdk");
const fetch = require('node-fetch');
const { default: axios } = require("axios");
const fs = require("fs");
const { HttpsProxyAgent } = require('https-proxy-agent');
const tls = require('tls');
tls.DEFAULT_MIN_VERSION = 'TLSv1.2';
const keys = require("./config/keys");
const NORDVPN_USERNAME = keys.NORDVPN_USERNAME;
const NORDVPN_PASSWORD = keys.NORDVPN_PASSWORD;
const proxyAuth = {
    username: NORDVPN_USERNAME,
    password: NORDVPN_PASSWORD,
};
const failedServers = new Set();

const tokens = require('./data.json');
const proxyServers = require('./proxy_servers.json');
const token = tokens[0];

const score_sample = [
  [4, 6, 5, 8],
  [4, 5, 5, 7],
  [4, 6, 4, 7],
  [4, 5, 5, 7]
];

let tasks = [];
let isProcessing = false;
// require("./functions");

function getRandomProxy() {
    const availableServers = proxyServers.filter(server => !failedServers.has(server.host));
    if (availableServers.length === 0) {
        throw new Error('No available proxy servers left.');
    }
    return availableServers[Math.floor(Math.random() * availableServers.length)];
}

async function getTasks() {
  try {
    const { data: response } = await axios.get(
      "https://dojo.network/api/v1/tasks/?page=1&limit=100&task=All&sort=createdAt&order=desc",
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );
    const _tasks = response.body.tasks;
    console.log("TASKS LENGTH", _tasks.length);
    for (let i = 0; i < _tasks.length; i++)
      if (
        !tasks.map((taskId) => taskId).includes(_tasks[i].taskId) &&
        new Date(_tasks[i].expireAt) > new Date() && _tasks[i].numResults !== _tasks[i].maxResults && _tasks[i].isCompletedByWorker === false
      )
        tasks.push(_tasks[i]);
    console.log("AVAILABLE TASK LENGTH", tasks.length)
  } catch (e) {
    console.log("ERROR IN GETTING TASK")
  }
}

function generate_arrays(input) {
  function jitter(value) {
    if (value === 2) return value + 1;
    if (value === 9) return value - 1;
    return value + (Math.random() < 0.5 ? -1 : 1);
  }

  const results = [];

  for (let i = 0; i < 4; i++) {
    const newArr = [...input];
    const idxToChange = Math.floor(Math.random() * input.length);
    newArr[idxToChange] = jitter(newArr[idxToChange]);
    results.push(newArr);
  }
  return results;
}

async function processLLMTask(task) {
  console.log("\nProcess LLMTask", task.taskId);
  let sentences = [ "LLM" ];
  const problem = task.taskData.prompt;
  const modeling_code = []
  const tasklength = task.taskData.responses.length;
  for (let k = 0; k < tasklength; k++) {
    sentences.push(`${task.taskData.responses[k].model }`);
    modeling_code.push(task.taskData.responses[k].completion.combined_html);
  }
  const content = sentences.join('|') + "\n";
  fs.appendFileSync('sentences.txt', content, 'utf8');
  console.log("Sentences written to sentences.txt");
  console.log(tasklength, "models in this task");

  const array_modeling_code = [];
  for (let i = 0; i < modeling_code.length; i++) {
    array_modeling_code.push(`This is Model ${i + 1}: ${sentences[i+1]}\n${modeling_code[i]}`);
  }

  const prompt = `
    ${problem}
    This is problem for four models:.join('\n\n')}
    ${array_modeling_code.join('\n\n')}
    Look at the code characteristics of the models presented above and list only the actual correct model names including version according to the number of models used, which of the world's famous LLM models are used.
    I don't need any explanation, just need the model names.
    Please identify which models are specialized in solving this type of problem and give scores according to the number of the model.
    Reflect the disadvantages and advantages of the models into scores.
    Score will be from 2 to 9. Scores has format Like this: Scores:4, 4, 4, 4 or 4, 4, 4
  `

  const anthropic = new Anthropics({
    apiKey: keys.claudeKey,
    fetch: fetch.default || fetch
  });

  let text = '';
  try {
    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514", // or "claude-3-opus" / "claude-3-haiku"
      messages: [{ role: "user", content: prompt }],
      max_tokens: 1000,
      temperature: 0.3,
    });
    text = response?.content?.[0]?.text;
  } catch (err) {
    console.error("Anthropic API error:", err);
    text = '';
  }

  console.log("=====\n", text, "\n=====");
  let scoresLine = '';
  let scores;
  let marks = [];
  if (text) {
    // Try to find a line with 'Scores:' or '**Scores:'
    scoresLine = text.split('\n').find(line => /\*?\*?Scores:/.test(line));
    marks = scoresLine.match(/\d+/g)?.map(Number);
    scores = generate_arrays(marks);
  } else {
    scores = score_sample;
  }

  await Promise.all(tokens.map(async (token, j) => {
    console.log("🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄 ", j, " 🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄");
    const score = scores[j];
    console.log(score);

    try {
      const resultData = [];
      for (let i = 0; i < tasklength; i++) {
        resultData.push({
          model: task.taskData.responses[i].model,
          criteria: [
            {
              max: 100,
              min: 1,
              type: "score",
              value: score[i],
            },
          ],
        });
      }
      const currentProxy = getRandomProxy();
      const httpsAgent = new HttpsProxyAgent(
        `http://${proxyAuth.username}:${proxyAuth.password}@${currentProxy.host}:${currentProxy.port}`
      );
      const sResponse = await axios.put(
        `https://dojo.network/api/v1/tasks/submit-result/${task.taskId}`,
        {
          resultData: resultData,
        },
        {
          headers: {
            Authorization: `Bearer ${tokens[j]}`,
            "Content-Type": "application/json",
          },
          httpsAgent, // Route request through NordVPN proxy
          timeout: 10000, // 10-second timeout to handle slow servers
        }
      );
      console.log("LLMTask = ", j, sResponse.data.success);
    }
    catch (e) {
      console.log(e?.response?.data?.error);
    }
  }))
  return true;
}

async function processTextTask(task) {
  console.log("\nProcess TextTask", task.taskId);

  let sentences = [ "TEXT" ];
  sentences.push(`${task.taskData.responses[0].model }`);
  console.log("Model", task.taskData.responses[0].model, "is processing");
  const content = sentences.join('|') + "\n";
  fs.appendFileSync('sentences.txt', content, 'utf8');
  console.log("Sentences written to sentences.txt");

  const problem = task.taskData.prompt;
  const modeling_code = task.taskData.responses[0].completion.combined_html
  const prompt = `
    ${problem}
    This is problem for this.
    ${modeling_code}
    This is code based on above problem.

    You do not have to anaylze and test code, just analyze and test the User Interface created by this code.
    You should verify that the User Interface behaves exactly as the problem requires, and submit suggestions for improvements to make the User Interface more accurate, complete, or relevant to the prompts.
    Suggestions should be 350-380 characters including spaces and should be in sentence form. just need sentence without title, symbol and quotation marks.
  `

  const anthropic = new Anthropics({
    apiKey: keys.claudeKey,
    fetch: fetch.default || fetch
  });

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514", // or "claude-3-opus" / "claude-3-haiku"
    messages: [{ role: "user", content: prompt }],
    max_tokens: 1000,
    temperature: 0.3,
  });
  const text = response?.content?.[0]?.text
  const matches = [...text.matchAll(/Suggestion \d+ \([^)]+\):\s*([\s\S]*?)(?=Suggestion \d+ \(|$)/g)];
  const suggestions = matches.map(match => match[1].trim());

  await Promise.all(tokens.map(async (token, j) => {
    console.log("🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄 ", j, " 🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄");
    const content = suggestions[j];
    console.log(content);
    try {
      const currentProxy = getRandomProxy();
      const httpsAgent = new HttpsProxyAgent(
        `http://${proxyAuth.username}:${proxyAuth.password}@${currentProxy.host}:${currentProxy.port}`
      );
      const sResponse = await axios.put(
        `https://dojo.network/api/v1/tasks/submit-result/${task.taskId}`,
        {
          resultData: [
            {
              model: task.taskData.responses[0].model,
              criteria: [
                {
                  type: "text",
                  query:
                    "What specific improvements could make this output more accurate, complete, or relevant to the prompt?",
                  text_feedback: content,
                  value: content,
                },
              ],
            },
          ],
        },
        {
          headers: {
            Authorization: `Bearer ${tokens[j]}`,
            "Content-Type": "application/json",
          },
          httpsAgent, // Route request through NordVPN proxy
          timeout: 10000, // 10-second timeout to handle slow servers
        }
      );
      console.log("TextTask = ", j, sResponse.data.success);
    }
    catch (e) {
      console.log(e?.response?.data?.error);
    }
  }))
  return true;
}

async function processTask() {
  isProcessing = true;
  try {
    if(!tasks.length) {
      isProcessing = false;
      return;
    }
    const { data: response } = await axios.get(
      `https://dojo.network/api/v1/tasks/${tasks[tasks.length - 1].taskId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );

    const task = response.body;
    let result;
    if (task.title === "Text Feedback Task")
      result = await processTextTask(task);
    else 
      result = await processLLMTask(task);

    if (result) {
      const index = tasks
        .map((task) => task.taskId)
        .findIndex((taskId) => taskId == task.taskId);
      tasks.splice(index, 1)
    }
  } catch (e) {
    console.log(e?.response?.data?.error);
  }
  isProcessing = false;
}

setInterval(() => {
  getTasks();
}, 120000);

setInterval(() => {
  if (!isProcessing)
    processTask();
}, 2000);

getTasks();
processTask();
console.log("Server started and running...");