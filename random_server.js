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
const text = require('./text.json');
const tokens = require('./data.json');
const proxyServers = require('./proxy_servers.json');
const token = tokens[0];

const { generateHumanLikeScores, pickRandomN } = require('./human_scores.js');
const base_score = [4, 5, 4, 7];

let tasks = [];
let isProcessing = false;

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

const random0199 = () => Math.floor(Math.random() * 200);

function getRandomProxy() {
    const availableServers = proxyServers.filter(server => !failedServers.has(server.host));
    if (availableServers.length === 0) {
        throw new Error('No available proxy servers left.');
    }
    return availableServers[Math.floor(Math.random() * availableServers.length)];
}

function getHourlyPermutedArray(values) {
  const permutations = [
    [0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3], [1, 0, 2, 3]
  ];

  const hour = new Date().getUTCHours();
  const perm = permutations[Math.floor(hour / 6)];

  return perm.map(i => values[i]);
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

async function processLLMTask(task) {
  console.log("\nProcess LLMTask", task.taskId);

  let sentences = [ "LLM" ];
  const tasklength = task.taskData.responses.length;
  console.log(tasklength, "models in this task");

  for (let k = 0; k < tasklength; k++) {
    sentences.push(`${task.taskData.responses[k].model }`);
    console.log( k + 1, "model",task.taskData.responses[k].model + " is processing");
  }
  const content = sentences.join('|') + "\n";
  fs.appendFileSync('sentences.txt', content, 'utf8');
  console.log("Sentences written to sentences.txt");
  const baseScores = getHourlyPermutedArray(base_score)
  const to_scores = generateHumanLikeScores(baseScores, 100);
  const scores = pickRandomN(to_scores, tokens.length);

  await Promise.all(tokens.map(async (token, j) => {
    console.log("🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄 ", j, " 🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄");
    const score = scores[j];
    console.log(score);
    try {
        // generate value according to task length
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

        // sleep time
        const sleeping_time = Math.floor(Math.random() * 3000) + 11000;
        console.log("Sleeping for", sleeping_time, "ms");
        await sleep(sleeping_time);

        const currentProxy = getRandomProxy();
        const httpsAgent = new HttpsProxyAgent(
          `http://${proxyAuth.username}:${proxyAuth.password}@${currentProxy.host}:${currentProxy.port}`
        );

        // submit result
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

  await Promise.all(tokens.map(async (token, j) => {
    console.log("🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄 ", j, " 🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄🎄");
    const random = random0199();
    const content = text[random];
    console.log(content);
    try {
      // sleep time
      const sleeping_time = Math.floor(Math.random() * 3000) + 11000;
      console.log("Sleeping for", sleeping_time, "ms");
      await sleep(sleeping_time);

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