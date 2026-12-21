export namespace fleet {
	
	export class ChannelView {
	    name: string;
	    title?: string;
	    topic?: string;
	    archived?: boolean;
	    helpers: number;
	
	    static createFrom(source: any = {}) {
	        return new ChannelView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.title = source["title"];
	        this.topic = source["topic"];
	        this.archived = source["archived"];
	        this.helpers = source["helpers"];
	    }
	}
	export class NodeHealth {
	    name: string;
	    ready: boolean;
	    diskPressure: boolean;
	    memoryPressure: boolean;
	    diskFreeGB: number;
	    diskTotalGB: number;
	
	    static createFrom(source: any = {}) {
	        return new NodeHealth(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.ready = source["ready"];
	        this.diskPressure = source["diskPressure"];
	        this.memoryPressure = source["memoryPressure"];
	        this.diskFreeGB = source["diskFreeGB"];
	        this.diskTotalGB = source["diskTotalGB"];
	    }
	}
	export class Health {
	    nodes: NodeHealth[];
	    runtimeMissing?: string[];
	    runtimeVersion?: string;
	    runtimeLatest?: string;
	    runtimeOutdated?: boolean;
	    signIn: string;
	    codex: boolean;
	    gemini: boolean;
	    sandbox?: string;
	    sandboxAvailable: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Health(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.nodes = this.convertValues(source["nodes"], NodeHealth);
	        this.runtimeMissing = source["runtimeMissing"];
	        this.runtimeVersion = source["runtimeVersion"];
	        this.runtimeLatest = source["runtimeLatest"];
	        this.runtimeOutdated = source["runtimeOutdated"];
	        this.signIn = source["signIn"];
	        this.codex = source["codex"];
	        this.gemini = source["gemini"];
	        this.sandbox = source["sandbox"];
	        this.sandboxAvailable = source["sandboxAvailable"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class HelperUse {
	    cpu: number;
	    memGB: number;
	    diskGB: number;
	    cpuSize: number;
	    memSizeGB: number;
	    stage?: string;
	
	    static createFrom(source: any = {}) {
	        return new HelperUse(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.cpu = source["cpu"];
	        this.memGB = source["memGB"];
	        this.diskGB = source["diskGB"];
	        this.cpuSize = source["cpuSize"];
	        this.memSizeGB = source["memSizeGB"];
	        this.stage = source["stage"];
	    }
	}
	export class Problem {
	    session: string;
	    pod: string;
	    reason: string;
	    text: string;
	
	    static createFrom(source: any = {}) {
	        return new Problem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.session = source["session"];
	        this.pod = source["pod"];
	        this.reason = source["reason"];
	        this.text = source["text"];
	    }
	}
	export class NodeUse {
	    name: string;
	    ready: boolean;
	    diskPressure: boolean;
	    memoryPressure: boolean;
	    diskFreeGB: number;
	    diskTotalGB: number;
	    cpuUsed: number;
	    cpuTotal: number;
	    memUsedGB: number;
	    memTotalGB: number;
	
	    static createFrom(source: any = {}) {
	        return new NodeUse(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.ready = source["ready"];
	        this.diskPressure = source["diskPressure"];
	        this.memoryPressure = source["memoryPressure"];
	        this.diskFreeGB = source["diskFreeGB"];
	        this.diskTotalGB = source["diskTotalGB"];
	        this.cpuUsed = source["cpuUsed"];
	        this.cpuTotal = source["cpuTotal"];
	        this.memUsedGB = source["memUsedGB"];
	        this.memTotalGB = source["memTotalGB"];
	    }
	}
	export class Monitor {
	    nodes: NodeUse[];
	    helpers: Record<string, HelperUse>;
	    problems: Problem[];
	    dead: number;
	
	    static createFrom(source: any = {}) {
	        return new Monitor(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.nodes = this.convertValues(source["nodes"], NodeUse);
	        this.helpers = this.convertValues(source["helpers"], HelperUse, true);
	        this.problems = this.convertValues(source["problems"], Problem);
	        this.dead = source["dead"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class PlaybookInfo {
	    name: string;
	    title: string;
	    description: string;
	    input: string;
	    team?: boolean;
	    seats: number;
	    people?: number;
	    quorum: number;
	    assistants?: string[];
	    maxMinutes: number;
	    error?: string;
	    unready?: string[];
	
	    static createFrom(source: any = {}) {
	        return new PlaybookInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.title = source["title"];
	        this.description = source["description"];
	        this.input = source["input"];
	        this.team = source["team"];
	        this.seats = source["seats"];
	        this.people = source["people"];
	        this.quorum = source["quorum"];
	        this.assistants = source["assistants"];
	        this.maxMinutes = source["maxMinutes"];
	        this.error = source["error"];
	        this.unready = source["unready"];
	    }
	}
	
	export class RunRequest {
	    playbook: string;
	    input: string;
	    seats?: number;
	    quorum?: number;
	    for?: string[];
	
	    static createFrom(source: any = {}) {
	        return new RunRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.playbook = source["playbook"];
	        this.input = source["input"];
	        this.seats = source["seats"];
	        this.quorum = source["quorum"];
	        this.for = source["for"];
	    }
	}
	export class SeatView {
	    name: string;
	    role?: string;
	    who: string;
	    human?: boolean;
	    by?: string;
	    state: string;
	    decision?: string;
	    confidence?: number;
	    findings?: number;
	
	    static createFrom(source: any = {}) {
	        return new SeatView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.role = source["role"];
	        this.who = source["who"];
	        this.human = source["human"];
	        this.by = source["by"];
	        this.state = source["state"];
	        this.decision = source["decision"];
	        this.confidence = source["confidence"];
	        this.findings = source["findings"];
	    }
	}
	export class RunView {
	    lead: string;
	    playbook: string;
	    title?: string;
	    input: string;
	    inputKind?: string;
	    // Go type: time
	    startedAt: any;
	    // Go type: time
	    deadline: any;
	    seats: SeatView[];
	    votes: Record<string, number>;
	    options?: string[];
	    quorum: number;
	    decided?: boolean;
	    decision?: string;
	    open?: boolean;
	    over?: boolean;
	    cleaned?: boolean;
	    summary?: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new RunView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.lead = source["lead"];
	        this.playbook = source["playbook"];
	        this.title = source["title"];
	        this.input = source["input"];
	        this.inputKind = source["inputKind"];
	        this.startedAt = this.convertValues(source["startedAt"], null);
	        this.deadline = this.convertValues(source["deadline"], null);
	        this.seats = this.convertValues(source["seats"], SeatView);
	        this.votes = source["votes"];
	        this.options = source["options"];
	        this.quorum = source["quorum"];
	        this.decided = source["decided"];
	        this.decision = source["decision"];
	        this.open = source["open"];
	        this.over = source["over"];
	        this.cleaned = source["cleaned"];
	        this.summary = source["summary"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class StartEvent {
	    // Go type: time
	    at: any;
	    warning: boolean;
	    text: string;
	
	    static createFrom(source: any = {}) {
	        return new StartEvent(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.at = this.convertValues(source["at"], null);
	        this.warning = source["warning"];
	        this.text = source["text"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class StartStep {
	    key: string;
	    label: string;
	    state: string;
	    detail?: string;
	
	    static createFrom(source: any = {}) {
	        return new StartStep(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.label = source["label"];
	        this.state = source["state"];
	        this.detail = source["detail"];
	    }
	}
	export class Startup {
	    pod: string;
	    node?: string;
	    // Go type: time
	    since: any;
	    steps: StartStep[];
	    events: StartEvent[];
	    log: string[];
	    logFrom?: string;
	    problem?: string;
	    ready: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Startup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.pod = source["pod"];
	        this.node = source["node"];
	        this.since = this.convertValues(source["since"], null);
	        this.steps = this.convertValues(source["steps"], StartStep);
	        this.events = this.convertValues(source["events"], StartEvent);
	        this.log = source["log"];
	        this.logFrom = source["logFrom"];
	        this.problem = source["problem"];
	        this.ready = source["ready"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace main {
	
	export class Action {
	    type: string;
	    params?: Record<string, string>;
	    result?: string;
	
	    static createFrom(source: any = {}) {
	        return new Action(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.params = source["params"];
	        this.result = source["result"];
	    }
	}
	export class RequestDraft {
	    label: string;
	    intent: string;
	    text: string;
	    link?: string;
	
	    static createFrom(source: any = {}) {
	        return new RequestDraft(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.label = source["label"];
	        this.intent = source["intent"];
	        this.text = source["text"];
	        this.link = source["link"];
	    }
	}
	export class RequestCard {
	    request?: string;
	    title?: string;
	    state?: string;
	    suggested: string;
	    to?: string;
	    proposal?: string;
	    drafts: RequestDraft[];
	
	    static createFrom(source: any = {}) {
	        return new RequestCard(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.request = source["request"];
	        this.title = source["title"];
	        this.state = source["state"];
	        this.suggested = source["suggested"];
	        this.to = source["to"];
	        this.proposal = source["proposal"];
	        this.drafts = this.convertValues(source["drafts"], RequestDraft);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Asking {
	    name: string;
	    session?: string;
	    text: string;
	    options?: string[];
	    idle: boolean;
	    permission?: boolean;
	    action?: Action;
	    request?: RequestCard;
	
	    static createFrom(source: any = {}) {
	        return new Asking(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.session = source["session"];
	        this.text = source["text"];
	        this.options = source["options"];
	        this.idle = source["idle"];
	        this.permission = source["permission"];
	        this.action = this.convertValues(source["action"], Action);
	        this.request = this.convertValues(source["request"], RequestCard);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FileChange {
	    path: string;
	    added: number;
	    deleted: number;
	    committed: boolean;
	
	    static createFrom(source: any = {}) {
	        return new FileChange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.added = source["added"];
	        this.deleted = source["deleted"];
	        this.committed = source["committed"];
	    }
	}
	export class Changes {
	    branch: string;
	    files: FileChange[];
	    added: number;
	    deleted: number;
	    bundles?: string[];
	    note?: string;
	
	    static createFrom(source: any = {}) {
	        return new Changes(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.branch = source["branch"];
	        this.files = this.convertValues(source["files"], FileChange);
	        this.added = source["added"];
	        this.deleted = source["deleted"];
	        this.bundles = source["bundles"];
	        this.note = source["note"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ChannelsResult {
	    channels: fleet.ChannelView[];
	    reason?: string;
	
	    static createFrom(source: any = {}) {
	        return new ChannelsResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.channels = this.convertValues(source["channels"], fleet.ChannelView);
	        this.reason = source["reason"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class CodexOnMac {
	    login: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CodexOnMac(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.login = source["login"];
	    }
	}
	export class CodexSignIn {
	    kind: string;
	
	    static createFrom(source: any = {}) {
	        return new CodexSignIn(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	    }
	}
	export class Copied {
	    files: number;
	    bytes: number;
	    entries: string[];
	    more: number;
	    branch?: string;
	    changed: number;
	    git: boolean;
	    from: string;
	    fromKey?: string;
	    conversation: string;
	    leftBehind: boolean;
	    unknown?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Copied(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.files = source["files"];
	        this.bytes = source["bytes"];
	        this.entries = source["entries"];
	        this.more = source["more"];
	        this.branch = source["branch"];
	        this.changed = source["changed"];
	        this.git = source["git"];
	        this.from = source["from"];
	        this.fromKey = source["fromKey"];
	        this.conversation = source["conversation"];
	        this.leftBehind = source["leftBehind"];
	        this.unknown = source["unknown"];
	    }
	}
	export class FoundGreenhouse {
	    context: string;
	    namespace: string;
	    version?: string;
	    helpers: number;
	
	    static createFrom(source: any = {}) {
	        return new FoundGreenhouse(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.context = source["context"];
	        this.namespace = source["namespace"];
	        this.version = source["version"];
	        this.helpers = source["helpers"];
	    }
	}
	export class DiscoverResult {
	    found: FoundGreenhouse[];
	    errors?: Record<string, string>;
	
	    static createFrom(source: any = {}) {
	        return new DiscoverResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.found = this.convertValues(source["found"], FoundGreenhouse);
	        this.errors = source["errors"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FederationInfo {
	    rule: string;
	    organization: string;
	    serviceAccount: string;
	    workspace: string;
	
	    static createFrom(source: any = {}) {
	        return new FederationInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.rule = source["rule"];
	        this.organization = source["organization"];
	        this.serviceAccount = source["serviceAccount"];
	        this.workspace = source["workspace"];
	    }
	}
	export class FederationSetup {
	    issuer: string;
	    subject: string;
	    audience: string;
	    keys: string;
	    public: boolean;
	
	    static createFrom(source: any = {}) {
	        return new FederationSetup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.issuer = source["issuer"];
	        this.subject = source["subject"];
	        this.audience = source["audience"];
	        this.keys = source["keys"];
	        this.public = source["public"];
	    }
	}
	
	export class Wait {
	    reason: string;
	    since: string;
	
	    static createFrom(source: any = {}) {
	        return new Wait(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.reason = source["reason"];
	        this.since = source["since"];
	    }
	}
	export class Row {
	    name: string;
	    parent?: string;
	    channel?: string;
	    depth: number;
	    phase: string;
	    glyph: string;
	    title: string;
	    displayName?: string;
	    activity: string;
	    turn?: string;
	    message: string;
	    task: string;
	    agent: string;
	    cpu: string;
	    mem: string;
	    age: string;
	    paused: boolean;
	    asleep?: boolean;
	    waking?: boolean;
	    command: boolean;
	    question?: Asking;
	    exit?: number;
	    attachable: boolean;
	    tags?: string[];
	    owner?: string;
	    collabOpen?: boolean;
	    about?: string;
	    stage?: string;
	    wait?: Wait;
	
	    static createFrom(source: any = {}) {
	        return new Row(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.parent = source["parent"];
	        this.channel = source["channel"];
	        this.depth = source["depth"];
	        this.phase = source["phase"];
	        this.glyph = source["glyph"];
	        this.title = source["title"];
	        this.displayName = source["displayName"];
	        this.activity = source["activity"];
	        this.turn = source["turn"];
	        this.message = source["message"];
	        this.task = source["task"];
	        this.agent = source["agent"];
	        this.cpu = source["cpu"];
	        this.mem = source["mem"];
	        this.age = source["age"];
	        this.paused = source["paused"];
	        this.asleep = source["asleep"];
	        this.waking = source["waking"];
	        this.command = source["command"];
	        this.question = this.convertValues(source["question"], Asking);
	        this.exit = source["exit"];
	        this.attachable = source["attachable"];
	        this.tags = source["tags"];
	        this.owner = source["owner"];
	        this.collabOpen = source["collabOpen"];
	        this.about = source["about"];
	        this.stage = source["stage"];
	        this.wait = this.convertValues(source["wait"], Wait);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Target {
	    name: string;
	    context: string;
	    namespace: string;
	
	    static createFrom(source: any = {}) {
	        return new Target(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.context = source["context"];
	        this.namespace = source["namespace"];
	    }
	}
	export class Fleet {
	    target: Target;
	    rows: Row[];
	    loose?: Asking[];
	    readAt: string;
	    needsYou: number;
	    running: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new Fleet(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.target = this.convertValues(source["target"], Target);
	        this.rows = this.convertValues(source["rows"], Row);
	        this.loose = this.convertValues(source["loose"], Asking);
	        this.readAt = source["readAt"];
	        this.needsYou = source["needsYou"];
	        this.running = source["running"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FolderInfo {
	    path: string;
	    name: string;
	    session: boolean;
	    recent: boolean;
	    codex: boolean;
	    codexRecent: boolean;
	
	    static createFrom(source: any = {}) {
	        return new FolderInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.session = source["session"];
	        this.recent = source["recent"];
	        this.codex = source["codex"];
	        this.codexRecent = source["codexRecent"];
	    }
	}
	
	export class Garden {
	    target: Target;
	    where: string;
	    local: boolean;
	    vmStatus: string;
	
	    static createFrom(source: any = {}) {
	        return new Garden(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.target = this.convertValues(source["target"], Target);
	        this.where = source["where"];
	        this.local = source["local"];
	        this.vmStatus = source["vmStatus"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GeminiSignIn {
	    kind: string;
	    gateway: boolean;
	
	    static createFrom(source: any = {}) {
	        return new GeminiSignIn(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.gateway = source["gateway"];
	    }
	}
	export class ModelKey {
	    mode: string;
	    kind?: string;
	    stored?: string;
	    federation: FederationInfo;
	    leftover: boolean;
	    accounts?: sessions.Account[];
	
	    static createFrom(source: any = {}) {
	        return new ModelKey(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mode = source["mode"];
	        this.kind = source["kind"];
	        this.stored = source["stored"];
	        this.federation = this.convertValues(source["federation"], FederationInfo);
	        this.leftover = source["leftover"];
	        this.accounts = this.convertValues(source["accounts"], sessions.Account);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GardenSettings {
	    egress: sessions.Egress;
	    refused: sessions.Refusal[];
	    model: ModelKey;
	    codex: CodexSignIn;
	    gemini: GeminiSignIn;
	
	    static createFrom(source: any = {}) {
	        return new GardenSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.egress = this.convertValues(source["egress"], sessions.Egress);
	        this.refused = this.convertValues(source["refused"], sessions.Refusal);
	        this.model = this.convertValues(source["model"], ModelKey);
	        this.codex = this.convertValues(source["codex"], CodexSignIn);
	        this.gemini = this.convertValues(source["gemini"], GeminiSignIn);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GeminiOnMac {
	    login: boolean;
	
	    static createFrom(source: any = {}) {
	        return new GeminiOnMac(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.login = source["login"];
	    }
	}
	
	export class HelperHits {
	    session: string;
	    hits: sessions.SearchHit[];
	
	    static createFrom(source: any = {}) {
	        return new HelperHits(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.session = source["session"];
	        this.hits = this.convertValues(source["hits"], sessions.SearchHit);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class InstallRequest {
	    name: string;
	    host: string;
	    port: number;
	    user: string;
	    keyFile: string;
	    password: string;
	    sudoPassword: string;
	    namespace: string;
	    gvisor: boolean;
	    apiPort: number;
	    trustFingerprint: string;
	    copyFrom?: Target;
	    token?: string;
	    tailscaleAuthKey?: string;
	
	    static createFrom(source: any = {}) {
	        return new InstallRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.host = source["host"];
	        this.port = source["port"];
	        this.user = source["user"];
	        this.keyFile = source["keyFile"];
	        this.password = source["password"];
	        this.sudoPassword = source["sudoPassword"];
	        this.namespace = source["namespace"];
	        this.gvisor = source["gvisor"];
	        this.apiPort = source["apiPort"];
	        this.trustFingerprint = source["trustFingerprint"];
	        this.copyFrom = this.convertValues(source["copyFrom"], Target);
	        this.token = source["token"];
	        this.tailscaleAuthKey = source["tailscaleAuthKey"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class KubeFileContext {
	    context: string;
	    server: string;
	    user: string;
	    namespace: string;
	    known: boolean;
	    refused?: string;
	
	    static createFrom(source: any = {}) {
	        return new KubeFileContext(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.context = source["context"];
	        this.server = source["server"];
	        this.user = source["user"];
	        this.namespace = source["namespace"];
	        this.known = source["known"];
	        this.refused = source["refused"];
	    }
	}
	export class KubeFile {
	    path: string;
	    contexts: KubeFileContext[];
	
	    static createFrom(source: any = {}) {
	        return new KubeFile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.contexts = this.convertValues(source["contexts"], KubeFileContext);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class KubePick {
	    context: string;
	    name: string;
	
	    static createFrom(source: any = {}) {
	        return new KubePick(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.context = source["context"];
	        this.name = source["name"];
	    }
	}
	export class LocalInstallRequest {
	    name: string;
	    cpus: number;
	    memoryGB: number;
	    diskGB: number;
	    gvisor: boolean;
	    copyFrom?: Target;
	    token?: string;
	
	    static createFrom(source: any = {}) {
	        return new LocalInstallRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.cpus = source["cpus"];
	        this.memoryGB = source["memoryGB"];
	        this.diskGB = source["diskGB"];
	        this.gvisor = source["gvisor"];
	        this.copyFrom = this.convertValues(source["copyFrom"], Target);
	        this.token = source["token"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class VM {
	    name: string;
	    status: string;
	
	    static createFrom(source: any = {}) {
	        return new VM(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.status = source["status"];
	    }
	}
	export class LocalStatus {
	    lima: boolean;
	    vms: VM[];
	    hint?: string;
	
	    static createFrom(source: any = {}) {
	        return new LocalStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.lima = source["lima"];
	        this.vms = this.convertValues(source["vms"], VM);
	        this.hint = source["hint"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class MCPAddress {
	    name: string;
	    url: string;
	
	    static createFrom(source: any = {}) {
	        return new MCPAddress(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.url = source["url"];
	    }
	}
	export class MacHits {
	    dir: string;
	    name: string;
	    agent: string;
	    hits: sessions.SearchHit[];
	
	    static createFrom(source: any = {}) {
	        return new MacHits(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.name = source["name"];
	        this.agent = source["agent"];
	        this.hits = this.convertValues(source["hits"], sessions.SearchHit);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class MacLine {
	    who: string;
	    text: string;
	
	    static createFrom(source: any = {}) {
	        return new MacLine(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.who = source["who"];
	        this.text = source["text"];
	    }
	}
	export class MacMCP {
	    name: string;
	    url?: string;
	    kind: string;
	
	    static createFrom(source: any = {}) {
	        return new MacMCP(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.url = source["url"];
	        this.kind = source["kind"];
	    }
	}
	export class MacSession {
	    agent: string;
	    dir: string;
	    name: string;
	    first: string;
	    // Go type: time
	    at: any;
	    recent: boolean;
	    last: MacLine[];
	
	    static createFrom(source: any = {}) {
	        return new MacSession(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.agent = source["agent"];
	        this.dir = source["dir"];
	        this.name = source["name"];
	        this.first = source["first"];
	        this.at = this.convertValues(source["at"], null);
	        this.recent = source["recent"];
	        this.last = this.convertValues(source["last"], MacLine);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Message {
	    from: string;
	    text: string;
	    at: string;
	    question?: string;
	    options?: string[];
	    answer?: string;
	    open?: boolean;
	    idle?: boolean;
	    permission?: boolean;
	    file?: string;
	    action?: Action;
	    request?: RequestCard;
	    id?: string;
	
	    static createFrom(source: any = {}) {
	        return new Message(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.from = source["from"];
	        this.text = source["text"];
	        this.at = source["at"];
	        this.question = source["question"];
	        this.options = source["options"];
	        this.answer = source["answer"];
	        this.open = source["open"];
	        this.idle = source["idle"];
	        this.permission = source["permission"];
	        this.file = source["file"];
	        this.action = this.convertValues(source["action"], Action);
	        this.request = this.convertValues(source["request"], RequestCard);
	        this.id = source["id"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class MovedHome {
	    dest: string;
	    resume: string;
	    note?: string;
	    copied: Copied;
	
	    static createFrom(source: any = {}) {
	        return new MovedHome(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dest = source["dest"];
	        this.resume = source["resume"];
	        this.note = source["note"];
	        this.copied = this.convertValues(source["copied"], Copied);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class NewSessionRequest {
	    task: string;
	    repo: string;
	    channel: string;
	    agent: string;
	    model: string;
	    image: string;
	    cpu: string;
	    memory: string;
	    sandbox: string;
	    dir: string;
	    continue: boolean;
	    mcp: string[];
	    allowHosts: boolean;
	
	    static createFrom(source: any = {}) {
	        return new NewSessionRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.task = source["task"];
	        this.repo = source["repo"];
	        this.channel = source["channel"];
	        this.agent = source["agent"];
	        this.model = source["model"];
	        this.image = source["image"];
	        this.cpu = source["cpu"];
	        this.memory = source["memory"];
	        this.sandbox = source["sandbox"];
	        this.dir = source["dir"];
	        this.continue = source["continue"];
	        this.mcp = source["mcp"];
	        this.allowHosts = source["allowHosts"];
	    }
	}
	export class PR {
	    url: string;
	    number: number;
	    title: string;
	    state: string;
	    passed: number;
	    pending: number;
	    failing?: string[];
	
	    static createFrom(source: any = {}) {
	        return new PR(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.url = source["url"];
	        this.number = source["number"];
	        this.title = source["title"];
	        this.state = source["state"];
	        this.passed = source["passed"];
	        this.pending = source["pending"];
	        this.failing = source["failing"];
	    }
	}
	export class Patch {
	    text: string;
	    cut: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Patch(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.text = source["text"];
	        this.cut = source["cut"];
	    }
	}
	export class PhoneURL {
	    label: string;
	    url: string;
	    host: string;
	    qr: string;
	
	    static createFrom(source: any = {}) {
	        return new PhoneURL(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.label = source["label"];
	        this.url = source["url"];
	        this.host = source["host"];
	        this.qr = source["qr"];
	    }
	}
	export class PhoneStatus {
	    on: boolean;
	    tailscale: boolean;
	    wifi: boolean;
	    relay: boolean;
	    links: PhoneURL[];
	    error?: string;
	    https?: string;
	    noHttps?: string;
	    notified: number;
	
	    static createFrom(source: any = {}) {
	        return new PhoneStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.on = source["on"];
	        this.tailscale = source["tailscale"];
	        this.wifi = source["wifi"];
	        this.relay = source["relay"];
	        this.links = this.convertValues(source["links"], PhoneURL);
	        this.error = source["error"];
	        this.https = source["https"];
	        this.noHttps = source["noHttps"];
	        this.notified = source["notified"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class PlanReading {
	    agent: string;
	    // Go type: time
	    at: any;
	    windows: fleet.PlanWindow[];
	    from: string;
	
	    static createFrom(source: any = {}) {
	        return new PlanReading(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.agent = source["agent"];
	        this.at = this.convertValues(source["at"], null);
	        this.windows = this.convertValues(source["windows"], fleet.PlanWindow);
	        this.from = source["from"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Preset {
	    name: string;
	    repo?: string;
	    agent?: string;
	    model?: string;
	    image?: string;
	    cpu?: string;
	    memory?: string;
	    sandbox?: string;
	
	    static createFrom(source: any = {}) {
	        return new Preset(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.repo = source["repo"];
	        this.agent = source["agent"];
	        this.model = source["model"];
	        this.image = source["image"];
	        this.cpu = source["cpu"];
	        this.memory = source["memory"];
	        this.sandbox = source["sandbox"];
	    }
	}
	export class Pulled {
	    dest: string;
	    note?: string;
	
	    static createFrom(source: any = {}) {
	        return new Pulled(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dest = source["dest"];
	        this.note = source["note"];
	    }
	}
	export class Queued {
	    id: string;
	    text: string;
	    at: string;
	
	    static createFrom(source: any = {}) {
	        return new Queued(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.text = source["text"];
	        this.at = source["at"];
	    }
	}
	export class Recipient {
	    target: Target;
	    session: string;
	
	    static createFrom(source: any = {}) {
	        return new Recipient(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.target = this.convertValues(source["target"], Target);
	        this.session = source["session"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	export class Schedule {
	    id: string;
	    text: string;
	    at?: string;
	    days?: number[];
	    everyMinutes?: number;
	    tz?: string;
	    paused?: boolean;
	    next?: string;
	
	    static createFrom(source: any = {}) {
	        return new Schedule(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.text = source["text"];
	        this.at = source["at"];
	        this.days = source["days"];
	        this.everyMinutes = source["everyMinutes"];
	        this.tz = source["tz"];
	        this.paused = source["paused"];
	        this.next = source["next"];
	    }
	}
	export class Sent {
	    delivered: string[];
	    failed?: string[];
	
	    static createFrom(source: any = {}) {
	        return new Sent(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.delivered = source["delivered"];
	        this.failed = source["failed"];
	    }
	}
	export class Member {
	    name: string;
	    // Go type: time
	    since: any;
	
	    static createFrom(source: any = {}) {
	        return new Member(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.since = source["since"];
	    }
	}
	export class Settings {
	    startVMs: boolean;
	    openAtLogin: boolean;
	    checkUpdates: boolean;
	    autoUpdate: boolean;
	    language: string;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.startVMs = source["startVMs"];
	        this.openAtLogin = source["openAtLogin"];
	        this.checkUpdates = source["checkUpdates"];
	        this.autoUpdate = source["autoUpdate"];
	        this.language = source["language"];
	    }
	}
	export class ShownFile {
	    name: string;
	    type: string;
	    data: string;
	    size: number;
	
	    static createFrom(source: any = {}) {
	        return new ShownFile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.type = source["type"];
	        this.data = source["data"];
	        this.size = source["size"];
	    }
	}
	export class TailnetStatus {
	    state: string;
	    loginURL?: string;
	    tailnet?: string;
	    ip?: string;
	    name?: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new TailnetStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.state = source["state"];
	        this.loginURL = source["loginURL"];
	        this.tailnet = source["tailnet"];
	        this.ip = source["ip"];
	        this.name = source["name"];
	        this.error = source["error"];
	    }
	}
	
	export class TranscriptView {
	    version: number;
	    same?: boolean;
	    entries: transcript.Entry[];
	    earlier: boolean;
	    none: boolean;
	    agent?: string;
	    usage: transcript.Usage;
	
	    static createFrom(source: any = {}) {
	        return new TranscriptView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.same = source["same"];
	        this.entries = this.convertValues(source["entries"], transcript.Entry);
	        this.earlier = source["earlier"];
	        this.none = source["none"];
	        this.agent = source["agent"];
	        this.usage = this.convertValues(source["usage"], transcript.Usage);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Update {
	    available: boolean;
	    version?: string;
	    url?: string;
	    notes?: string;
	
	    static createFrom(source: any = {}) {
	        return new Update(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.available = source["available"];
	        this.version = source["version"];
	        this.url = source["url"];
	        this.notes = source["notes"];
	    }
	}
	

}

export namespace sessions {
	
	export class Account {
	    label: string;
	    kind: string;
	    main?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Account(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.label = source["label"];
	        this.kind = source["kind"];
	        this.main = source["main"];
	    }
	}
	export class DraftView {
	    Question: string;
	    Session: string;
	    Options: string[];
	    Suggested: string;
	    Intent: string;
	    Text: string;
	
	    static createFrom(source: any = {}) {
	        return new DraftView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Question = source["Question"];
	        this.Session = source["Session"];
	        this.Options = source["Options"];
	        this.Suggested = source["Suggested"];
	        this.Intent = source["Intent"];
	        this.Text = source["Text"];
	    }
	}
	export class Egress {
	    mode: string;
	    enforced?: string;
	    proxy?: string;
	    hosts: string[];
	
	    static createFrom(source: any = {}) {
	        return new Egress(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mode = source["mode"];
	        this.enforced = source["enforced"];
	        this.proxy = source["proxy"];
	        this.hosts = source["hosts"];
	    }
	}
	export class FileEntry {
	    name: string;
	    dir: boolean;
	    size: number;
	    // Go type: time
	    modified: any;
	
	    static createFrom(source: any = {}) {
	        return new FileEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.dir = source["dir"];
	        this.size = source["size"];
	        this.modified = this.convertValues(source["modified"], null);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FolderSize {
	    total: number;
	    git?: number;
	    dirs: Record<string, number>;
	
	    static createFrom(source: any = {}) {
	        return new FolderSize(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.total = source["total"];
	        this.git = source["git"];
	        this.dirs = source["dirs"];
	    }
	}
	export class Refusal {
	    host: string;
	    count: number;
	    // Go type: time
	    last: any;
	    lookup: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Refusal(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.host = source["host"];
	        this.count = source["count"];
	        this.last = this.convertValues(source["last"], null);
	        this.lookup = source["lookup"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class RequestView {
	    Name: string;
	    Title: string;
	    Kind: string;
	    State: string;
	    Resolution: string;
	    From: v1alpha1.RequestParty;
	    To: v1alpha1.RequestParty;
	    MySide: string;
	    WaitsForMe: boolean;
	    Plan: string;
	    Delivered: string;
	    HandledIn: string;
	    Messages: v1alpha1.RequestMessage[];
	    Drafts: DraftView[];
	    // Go type: time
	    Updated: any;
	
	    static createFrom(source: any = {}) {
	        return new RequestView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Name = source["Name"];
	        this.Title = source["Title"];
	        this.Kind = source["Kind"];
	        this.State = source["State"];
	        this.Resolution = source["Resolution"];
	        this.From = this.convertValues(source["From"], v1alpha1.RequestParty);
	        this.To = this.convertValues(source["To"], v1alpha1.RequestParty);
	        this.MySide = source["MySide"];
	        this.WaitsForMe = source["WaitsForMe"];
	        this.Plan = source["Plan"];
	        this.Delivered = source["Delivered"];
	        this.HandledIn = source["HandledIn"];
	        this.Messages = this.convertValues(source["Messages"], v1alpha1.RequestMessage);
	        this.Drafts = this.convertValues(source["Drafts"], DraftView);
	        this.Updated = this.convertValues(source["Updated"], null);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SearchHit {
	    kind: string;
	    // Go type: time
	    at: any;
	    text: string;
	
	    static createFrom(source: any = {}) {
	        return new SearchHit(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.at = this.convertValues(source["at"], null);
	        this.text = source["text"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace transcript {
	
	export class Todo {
	    text: string;
	    status: string;
	
	    static createFrom(source: any = {}) {
	        return new Todo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.text = source["text"];
	        this.status = source["status"];
	    }
	}
	export class Tool {
	    name: string;
	    verb: string;
	    target: string;
	    detail?: string;
	    output?: string;
	    added?: number;
	    removed?: number;
	    error?: boolean;
	    done: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Tool(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.verb = source["verb"];
	        this.target = source["target"];
	        this.detail = source["detail"];
	        this.output = source["output"];
	        this.added = source["added"];
	        this.removed = source["removed"];
	        this.error = source["error"];
	        this.done = source["done"];
	    }
	}
	export class Entry {
	    id: string;
	    kind: string;
	    // Go type: time
	    at: any;
	    text?: string;
	    tool?: Tool;
	    todos?: Todo[];
	
	    static createFrom(source: any = {}) {
	        return new Entry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.kind = source["kind"];
	        this.at = this.convertValues(source["at"], null);
	        this.text = source["text"];
	        this.tool = this.convertValues(source["tool"], Tool);
	        this.todos = this.convertValues(source["todos"], Todo);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class Usage {
	    model?: string;
	    effort?: string;
	    context: number;
	    window?: number;
	    output: number;
	
	    static createFrom(source: any = {}) {
	        return new Usage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.model = source["model"];
	        this.effort = source["effort"];
	        this.context = source["context"];
	        this.window = source["window"];
	        this.output = source["output"];
	    }
	}

}

export namespace v1 {
	
	export class Time {
	
	
	    static createFrom(source: any = {}) {
	        return new Time(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	
	    }
	}

}

export namespace v1alpha1 {
	
	export class MCPServer {
	    name: string;
	    url?: string;
	    command?: string;
	    args?: string[];
	
	    static createFrom(source: any = {}) {
	        return new MCPServer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.url = source["url"];
	        this.command = source["command"];
	        this.args = source["args"];
	    }
	}
	export class RequestMessage {
	    id: string;
	    side: string;
	    intent: string;
	    text: string;
	    options?: string[];
	    chosen?: string;
	    approvedBy?: string;
	    at?: v1.Time;
	    link?: string;
	    accepts?: string;
	
	    static createFrom(source: any = {}) {
	        return new RequestMessage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.side = source["side"];
	        this.intent = source["intent"];
	        this.text = source["text"];
	        this.options = source["options"];
	        this.chosen = source["chosen"];
	        this.approvedBy = source["approvedBy"];
	        this.at = this.convertValues(source["at"], v1.Time);
	        this.link = source["link"];
	        this.accepts = source["accepts"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class RequestParty {
	    session?: string;
	    owner?: string;
	    about?: string;
	
	    static createFrom(source: any = {}) {
	        return new RequestParty(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.session = source["session"];
	        this.owner = source["owner"];
	        this.about = source["about"];
	    }
	}
	export class Schedule {
	    id: string;
	    text: string;
	    at?: string;
	    days?: number[];
	    everyMinutes?: number;
	    tz?: string;
	    paused?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Schedule(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.text = source["text"];
	        this.at = source["at"];
	        this.days = source["days"];
	        this.everyMinutes = source["everyMinutes"];
	        this.tz = source["tz"];
	        this.paused = source["paused"];
	    }
	}

}

